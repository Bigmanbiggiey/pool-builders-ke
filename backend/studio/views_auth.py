"""Sign-in: password → 2-step code (or first-time 2-step setup). One flow for the Studio and,
for superusers, for the dev admin too."""

from io import BytesIO

import qrcode
import qrcode.image.svg
from django.conf import settings
from django.contrib import messages
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.core import signing
from django.db import transaction
from django.http import Http404
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.http import url_has_allowed_host_and_scheme
from django.views.decorators.http import require_POST
from django_otp import login as otp_login
from django_otp import match_token, user_has_device
from django_otp.plugins.otp_static.models import StaticDevice, StaticToken
from django_otp.plugins.otp_totp.models import TOTPDevice

from .changelog import log
from .forms import AcceptInviteForm, CodeForm
from .models import Invite
from .roles import role_of, set_role

TRUST_COOKIE = "studio_trust"
TRUST_SALT = "studio.trust-device"


def _next(request, default="studio:home") -> str:
    nxt = request.POST.get("next") or request.GET.get("next") or ""
    if nxt and url_has_allowed_host_and_scheme(nxt, allowed_hosts={request.get_host()}, require_https=request.is_secure()):
        return nxt
    return reverse(default)


def _trusted_device(request, user):
    """A phone the user ticked "Trust this phone" on: skip the code for 30 days."""
    try:
        data = request.get_signed_cookie(TRUST_COOKIE, salt=TRUST_SALT, max_age=settings.STUDIO_TRUST_DEVICE_DAYS * 86400)
        user_id, device_id = signing.loads(data, salt=TRUST_SALT)
    except (KeyError, signing.BadSignature, ValueError, TypeError):
        return None
    if user_id != user.pk:
        return None
    return TOTPDevice.objects.filter(user=user, pk=device_id, confirmed=True).first()


def login_view(request):
    if request.user.is_authenticated and request.user.is_verified():
        return redirect(_next(request))
    error = ""
    if request.method == "POST":
        username = (request.POST.get("username") or "").strip().lower()
        password = request.POST.get("password") or ""
        user = authenticate(request, username=username, password=password)  # axes counts failures
        if user is None:
            error = "That email and password don’t match."
        elif role_of(user) is None:
            error = "This account has no Studio access. Ask the SPBK dev team."
        else:
            login(request, user)
            device = _trusted_device(request, user)
            if device:
                otp_login(request, device)
                return redirect(_next(request))
            target = "studio:verify" if user_has_device(user) else "studio:setup_2fa"
            nxt = request.POST.get("next") or ""
            return redirect(reverse(target) + (f"?next={nxt}" if nxt else ""))
    return render(request, "studio/auth/login.html", {"error": error, "next": request.GET.get("next", "")})


def verify_view(request):
    user = request.user
    if not user.is_authenticated:
        return redirect("studio:login")
    if user.is_verified():
        return redirect(_next(request))
    if not user_has_device(user):
        return redirect("studio:setup_2fa")
    backup = request.GET.get("backup") == "1" or request.POST.get("backup") == "1"
    form = CodeForm(request.POST or None)
    error = ""
    if request.method == "POST" and form.is_valid():
        code = form.cleaned_data["code"].replace(" ", "")
        throttled = [d for d in TOTPDevice.objects.filter(user=user, confirmed=True) if not d.verify_is_allowed()[0]]
        device = None if throttled and not backup else match_token(user, code)
        if throttled and not backup:
            error = "Too many tries. Wait a few seconds, then type the newest code."
        elif device is None:
            error = "That code didn’t work. Codes change every 30 seconds: try the newest one."
        else:
            otp_login(request, device)
            response = redirect(_next(request))
            if form.cleaned_data["trust"] and isinstance(device, TOTPDevice):
                response.set_signed_cookie(
                    TRUST_COOKIE, signing.dumps([user.pk, device.pk], salt=TRUST_SALT), salt=TRUST_SALT,
                    max_age=settings.STUDIO_TRUST_DEVICE_DAYS * 86400, httponly=True, secure=not settings.DEBUG, samesite="Lax",
                )
            if isinstance(device, StaticDevice):
                left = device.token_set.count()
                messages.warning(request, f"You used a backup code. {left} left. Make new ones in Account if you’re running low.")
            return response
    return render(request, "studio/auth/verify.html", {"form": form, "error": error, "backup": backup, "next": request.GET.get("next", "")})


def _qr_svg(uri: str) -> str:
    img = qrcode.make(uri, image_factory=qrcode.image.svg.SvgPathImage, box_size=8, border=2)
    out = BytesIO()
    img.save(out)
    return out.getvalue().decode()


def _new_backup_codes(user) -> list[str]:
    device, _ = StaticDevice.objects.get_or_create(user=user, name="Backup codes")
    device.token_set.all().delete()
    codes = [StaticToken.random_token() for _ in range(10)]
    for c in codes:
        device.token_set.create(token=c)
    return codes


def setup_2fa_view(request):
    user = request.user
    if not user.is_authenticated:
        return redirect("studio:login")
    if TOTPDevice.objects.filter(user=user, confirmed=True).exists():
        return redirect("studio:verify")
    device = TOTPDevice.objects.filter(user=user, confirmed=False).first() or TOTPDevice.objects.create(
        user=user, name="Authenticator app", confirmed=False)
    error = ""
    if request.method == "POST":
        code = (request.POST.get("code") or "").replace(" ", "")
        allowed, _ = device.verify_is_allowed()
        if not allowed:
            error = "Too many tries. Wait a few seconds, then type the newest code."
        elif device.verify_token(code):
            device.confirmed = True
            device.save()
            otp_login(request, device)
            request.session["studio_backup_codes"] = _new_backup_codes(user)
            return redirect(reverse("studio:backup_codes") + f"?next={request.POST.get('next', '')}")
        else:
            error = "That code didn’t match. Check the phone’s time is set automatically, then try the newest code."
    secret = device.config_url.split("secret=")[1].split("&")[0]
    return render(request, "studio/auth/setup_2fa.html", {
        "qr": _qr_svg(device.config_url), "secret": " ".join(secret[i:i + 4] for i in range(0, len(secret), 4)),
        "error": error, "next": request.GET.get("next", ""),
    })


def backup_codes_view(request):
    """Shown once, right after setup or after making new codes."""
    if not (request.user.is_authenticated and request.user.is_verified()):
        return redirect("studio:login")
    codes = request.session.pop("studio_backup_codes", None)
    if not codes:
        return redirect(_next(request))
    return render(request, "studio/auth/backup_codes.html", {"codes": codes, "next": _next(request)})


@require_POST
def logout_view(request):
    logout(request)
    messages.info(request, "You’re signed out.")
    return redirect("studio:login")


def accept_invite_view(request, token):
    invite = Invite.objects.filter(token=token).first()
    if invite is None:
        raise Http404
    if not invite.is_usable:
        return render(request, "studio/auth/invite_expired.html", status=410)
    form = AcceptInviteForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        with transaction.atomic():
            user = User.objects.create_user(username=invite.email, email=invite.email,
                                            password=form.cleaned_data["password1"], first_name=form.cleaned_data["first_name"])
            set_role(user, invite.role)
            invite.used_at = timezone.now()
            invite.save(update_fields=["used_at"])
        login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        log(request, f"{user.first_name} joined the Studio as {invite.get_role_display()}")
        return redirect("studio:setup_2fa")
    return render(request, "studio/auth/accept_invite.html", {"form": form, "invite": invite})

