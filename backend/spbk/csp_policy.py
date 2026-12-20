"""The Content-Security-Policy, built from settings (spbk/settings.py calls build_policy)."""

from urllib.parse import urlsplit

from django.utils.csp import CSP


def origin(url: str) -> str:
    parts = urlsplit(url or "")
    return f"{parts.scheme}://{parts.netloc}" if parts.scheme and parts.netloc else ""


def build_policy(*, vite_dev_origin: str = "", plausible_script: str = "", media_host: str = "") -> dict:
    """vite_dev_origin is set only while the Vite dev server serves the islands."""
    plausible = [o for o in [origin(plausible_script)] if o]
    media = [o for o in [origin(media_host)] if o]
    policy = {
        "default-src": [CSP.SELF],
        # The two inline scripts in base.html carry the per-request nonce. JSON-LD and json_script
        # blocks are data, not script, so CSP leaves them alone.
        "script-src": [CSP.SELF, CSP.NONCE, *plausible],
        # No inline styles: style attributes are refused (scripts setting element.style are fine).
        "style-src": [CSP.SELF],
        "img-src": [CSP.SELF, "data:", *media],
        "font-src": [CSP.SELF],
        "connect-src": [CSP.SELF, *plausible],
        "frame-ancestors": [CSP.NONE],
        "form-action": [CSP.SELF],
        "base-uri": [CSP.NONE],
        "object-src": [CSP.NONE],
        "report-uri": "/csp-report/",
    }
    if vite_dev_origin:
        # The Vite dev server injects <style> tags, and django-vite's dev preamble is an inline
        # script without a nonce: allow both, in development only. (With a nonce present browsers
        # ignore 'unsafe-inline', so the nonce is left out here.)
        ws = vite_dev_origin.replace("http", "ws", 1)
        policy.update({
            "script-src": [CSP.SELF, CSP.UNSAFE_INLINE, vite_dev_origin, *plausible],
            "style-src": [CSP.SELF, CSP.UNSAFE_INLINE, vite_dev_origin],
            "img-src": [*policy["img-src"], vite_dev_origin],
            "font-src": [CSP.SELF, vite_dev_origin],
            "connect-src": [CSP.SELF, vite_dev_origin, ws, *plausible],
        })
    return policy
