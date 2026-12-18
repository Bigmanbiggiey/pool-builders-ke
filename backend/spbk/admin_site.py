from django.conf import settings
from django.contrib import admin
from django.shortcuts import redirect
from django.urls import reverse
from django.utils.http import urlencode


class DevAdminSite(admin.AdminSite):
    """Only superusers who passed 2-step login may enter. Everyone else is turned away,
    including SPBK Owners and Editors (who have no business here)."""

    site_header = "SPBK dev admin"
    site_title = "SPBK dev admin"
    index_title = "Dev team only"

    def has_permission(self, request):
        user = request.user
        return bool(user.is_active and user.is_superuser and user.is_verified())

    def login(self, request, extra_context=None):
        # One sign-in flow for everyone: the Studio's password + 2-step pages.
        if request.user.is_authenticated and not request.user.is_superuser:
            return redirect("studio:home")
        next_url = request.GET.get("next") or reverse("admin:index")
        return redirect(f"{reverse('studio:login')}?{urlencode({'next': next_url})}")

    def each_context(self, request):
        request.session.set_expiry(settings.ADMIN_SESSION_AGE)
        return super().each_context(request)
