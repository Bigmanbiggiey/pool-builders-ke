import json

from django.conf import settings
from django.http import HttpResponse
from django.shortcuts import render
from django.urls import reverse
from django.views.decorators.http import require_GET

from . import content
from .designer import parse_design
from .jsonld import business_jsonld, faq_jsonld
from .models import SiteSettings


def designer_props(site: SiteSettings) -> dict:
    return {"whatsapp": site.whatsapp_number, "leadUrl": reverse("leads:create")}


def stages_props(stage_list) -> dict:
    return {
        "stages": [
            {"n": s.order, "title": s.title, "description": s.description, "duration": s.typical_duration}
            for s in stage_list
        ]
    }


def home(request):
    site = SiteSettings.load()
    stage_list = content.stages()
    faq_list = content.faqs(home_only=True)
    types = content.pool_types()
    ctx = {
        "stages": stage_list,
        "pool_types": types,
        "any_price": any(t.price_from_kes for t in types),
        "projects": content.featured_projects(),
        "tiktok_builds": content.TIKTOK_BUILDS,
        "testimonials": content.testimonials(),
        "clients": content.named_clients(),
        "counties": content.featured_counties(),
        "county_names": content.county_names(),
        "faqs": faq_list,
        "designer_props": designer_props(site),
        "stages_props": stages_props(stage_list),
        "jsonld": [business_jsonld(site, request, types), faq_jsonld(faq_list)],
    }
    return render(request, "core/home.html", ctx)


def design(request):
    site = SiteSettings.load()
    return render(
        request,
        "core/design.html",
        {
            "designer_props": designer_props(site),
            "jsonld": [business_jsonld(site, request)],
            # A shared link: its preview and the no-JS fallback name the same design.
            "shared": parse_design(request.GET),
        },
    )


def privacy(request):
    return render(request, "core/privacy.html")


def contact(request):
    site = SiteSettings.load()
    return render(request, "core/contact.html", {"jsonld": [business_jsonld(site, request)]})


def faq_page(request):
    faq_list = content.faqs()
    return render(request, "core/faq.html", {"faqs": faq_list, "jsonld": [faq_jsonld(faq_list)]})


@require_GET
def robots_txt(request):
    lines = ["User-agent: *", "Disallow: /studio/", "Disallow: /api/", f"Sitemap: {settings.SITE_URL}/sitemap.xml"]
    return HttpResponse("\n".join(lines) + "\n", content_type="text/plain")


def dumps_jsonld(data) -> str:
    return json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
