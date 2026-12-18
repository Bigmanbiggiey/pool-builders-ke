from django.conf import settings

from .models import SiteSettings


def business_jsonld(site: SiteSettings, request=None) -> dict:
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
    }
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
