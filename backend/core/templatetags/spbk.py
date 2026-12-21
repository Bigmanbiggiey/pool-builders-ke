import json

from django import template
from django.conf import settings
from django.utils.safestring import mark_safe
from django.contrib.humanize.templatetags.humanize import intcomma

from core.models import SiteSettings
from core.whatsapp import wa_href

register = template.Library()


@register.simple_tag
def wa(message: str = "") -> str:
    """WhatsApp link to SPBK with a prefilled message."""
    return wa_href(SiteSettings.load().whatsapp_number, message)


@register.filter
def kes(value) -> str:
    if value in (None, ""):
        return ""
    return f"KSh {intcomma(int(value))}"


@register.filter
def a_an(phrase: str) -> str:
    """"infinity pool" -> "an infinity pool"; "family pool" -> "a family pool"."""
    phrase = str(phrase)
    return f"{'an' if phrase[:1].lower() in 'aeiou' else 'a'} {phrase}" if phrase else ""


@register.filter
def absolute_url(url: str) -> str:
    """A full URL for share tags: storage URLs may already be absolute (object storage) or site-relative."""
    if not url or url.startswith(("http://", "https://")):
        return url or ""
    return settings.SITE_URL + url


@register.filter
def jsonld(value) -> str:
    """JSON for a <script type="application/ld+json"> block, safe against </script> injection."""
    text = json.dumps(value, ensure_ascii=False)
    return mark_safe(text.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026"))


@register.simple_tag
def mobile_cta_props(hide_ids: str = "") -> dict:
    site = SiteSettings.load()
    return {
        "whatsapp": site.whatsapp_number,
        "phoneDisplay": site.phone_display,
        "hideWhileVisibleIds": [i for i in hide_ids.split(",") if i],
    }
