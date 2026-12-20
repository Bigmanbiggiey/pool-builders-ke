from django.conf import settings
from django.templatetags.static import static

from .models import SiteSettings


def absolute(url: str) -> str:
    """Storage URLs may already be absolute (object storage) or site-relative."""
    return url if url.startswith(("http://", "https://")) else settings.SITE_URL + url


def price_range(pool_types) -> str:
    """Only from real starting prices: empty until at least one is set in the Studio."""
    prices = [t.price_from_kes for t in pool_types if t.price_from_kes]
    return f"From KSh {min(prices):,}" if prices else ""


def business_jsonld(site: SiteSettings, request=None, pool_types=None) -> dict:
    data = {
        "@context": "https://schema.org",
        "@type": "HomeAndConstructionBusiness",
        "name": site.business_name,
        "alternateName": site.short_name,
        "slogan": site.tagline,
        "url": settings.SITE_URL + "/",
        "telephone": "+" + site.whatsapp_number,
        "areaServed": {"@type": "Country", "name": "Kenya"},
        "sameAs": [u for u in [site.tiktok_url, site.x_url] if u],
        "knowsAbout": ["Swimming pool construction", "Infinity pools", "Jacuzzis", "Pool renovation"],
        # The share image until SPBK sends its logo file; then add a logo field and a "logo" key.
        "image": absolute(static("og/default.png")),
    }
    if pool_types is None:
        from core import content

        pool_types = content.pool_types()
    if price := price_range(pool_types):
        data["priceRange"] = price
    if site.email:
        data["email"] = site.email
    if site.address:
        data["address"] = {"@type": "PostalAddress", "streetAddress": site.address, "addressCountry": "KE"}
    return data


def faq_jsonld(faqs) -> dict | None:
    if not faqs:
        return None
    return {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {"@type": "Question", "name": f.question, "acceptedAnswer": {"@type": "Answer", "text": f.answer}}
            for f in faqs
        ],
    }


def breadcrumbs_jsonld(items: list[tuple[str, str]]) -> dict:
    return {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": name, "item": settings.SITE_URL + url}
            for i, (name, url) in enumerate(items)
        ],
    }


def project_list_jsonld(projects) -> dict | None:
    """ItemList of project pages (summary list: each item is only a URL)."""
    if not projects:
        return None
    return {
        "@context": "https://schema.org",
        "@type": "ItemList",
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "url": settings.SITE_URL + p.get_absolute_url()}
            for i, p in enumerate(projects)
        ],
    }


def project_images_jsonld(project, images) -> dict | None:
    """One ImageObject per project photo, captioned with its alt text."""
    if not images:
        return None
    return {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "ImageObject",
                "contentUrl": absolute(img.image.url),
                "caption": img.alt,
                **({"width": img.width, "height": img.height} if img.width and img.height else {}),
            }
            for img in images
        ],
    }
