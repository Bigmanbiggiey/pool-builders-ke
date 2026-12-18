from django.conf import settings


def client_ip(request) -> str:
    """Client IP for lockouts. Behind Cloudflare (origin firewalled to Cloudflare only) the real
    visitor IP is in CF-Connecting-IP; locally it's REMOTE_ADDR."""
    if getattr(settings, "TRUST_CF_CONNECTING_IP", False) and request.META.get("HTTP_CF_CONNECTING_IP"):
        return request.META["HTTP_CF_CONNECTING_IP"]
    return request.META.get("REMOTE_ADDR", "")
