"""The three access levels (PLAN-ADMIN.md §5a). Checked on the server in every Studio view."""

from functools import wraps

from django.contrib.auth.models import Group
from django.core.exceptions import PermissionDenied
from django.shortcuts import redirect
from django.urls import reverse
from django.utils.http import urlencode

DEV, OWNER, EDITOR = "dev", "owner", "editor"
GROUPS = {OWNER: "Owner", EDITOR: "Editor"}
ALL = (DEV, OWNER, EDITOR)
OWNERS = (DEV, OWNER)
LABELS = {DEV: "Dev team", OWNER: "Owner", EDITOR: "Editor"}


def role_of(user) -> str | None:
    if not user.is_authenticated or not user.is_active:
        return None
    if user.is_superuser:
        return DEV
    names = set(user.groups.values_list("name", flat=True))
    if GROUPS[OWNER] in names:
        return OWNER
    if GROUPS[EDITOR] in names:
        return EDITOR
    return None


def set_role(user, role: str) -> None:
    user.groups.remove(*Group.objects.filter(name__in=GROUPS.values()))
    user.groups.add(Group.objects.get(name=GROUPS[role]))
    user.is_staff = False  # Studio users never get Django admin access
    user.save(update_fields=["is_staff"])


def studio_view(*roles):
    """Allow only signed-in, 2-step-verified users with one of `roles`.

    Not signed in → login page. Signed in but no 2-step device → setup. Device but not
    verified this session → code page. Wrong role → 403 (never a silent redirect)."""
    allowed = roles or ALL

    def decorator(view):
        @wraps(view)
        def wrapped(request, *args, **kwargs):
            user = request.user
            if not user.is_authenticated:
                return redirect(f"{reverse('studio:login')}?{urlencode({'next': request.get_full_path()})}")
            role = role_of(user)
            if role is None:
                raise PermissionDenied("This account has no Studio access.")
            if not user.is_verified():
                from django_otp import user_has_device

                target = "studio:verify" if user_has_device(user) else "studio:setup_2fa"
                return redirect(f"{reverse(target)}?{urlencode({'next': request.get_full_path()})}")
            if role not in allowed:
                raise PermissionDenied("Your role can't open this page.")
            request.studio_role = role
            return view(request, *args, **kwargs)

        wrapped.studio_roles = allowed
        return wrapped

    return decorator
