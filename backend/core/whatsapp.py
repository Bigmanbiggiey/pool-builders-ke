"""Server-side WhatsApp links, used where no island is involved (plain links, no-JS fallbacks)."""

from urllib.parse import quote


def wa_href(number: str, message: str = "") -> str:
    base = f"https://wa.me/{number}"
    return f"{base}?text={quote(message)}" if message else base
