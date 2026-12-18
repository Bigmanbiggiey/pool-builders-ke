from django.conf import settings

from .models import SiteSettings


def site(request):
    return {
        "site": SiteSettings.load(),
        "SITE_URL": settings.SITE_URL,
        "PLAUSIBLE_DOMAIN": settings.PLAUSIBLE_DOMAIN,
        "PLAUSIBLE_SCRIPT": settings.PLAUSIBLE_SCRIPT,
    }
