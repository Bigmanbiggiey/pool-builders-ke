import json
import logging
from dataclasses import replace
from urllib.parse import urlsplit

from django.conf import settings
from django.core.cache import cache
from django.http import HttpResponse
from django.shortcuts import render
from django.urls import reverse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from . import content
from .designer import MATERIAL_LAYERS, parse_design
from .jsonld import business_jsonld, faq_jsonld
from .models import SiteSettings


def designer_props(site: SiteSettings) -> dict:
    # The catalogue rides along in the page's JSON: no extra request when the material studio opens.
    return {"whatsapp": site.whatsapp_number, "leadUrl": reverse("leads:create"), "materials": content.materials()}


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
    props = designer_props(site)
    shared = parse_design(request.GET)
    if shared and shared.materials and not _known_picks(shared.materials, props["materials"]):
        shared = replace(shared, materials=None)  # an old link, or options SPBK has since hidden
    return render(
        request,
        "core/design.html",
        {
            "designer_props": props,
            "jsonld": [business_jsonld(site, request)],
            # A shared link: its preview and the no-JS fallback name the same design.
            "shared": shared,
        },
    )


def _known_picks(picks, catalogue) -> bool:
    if not catalogue:
        return False
    return all(any(o["key"] == key for o in catalogue["layers"][layer]) for layer, key in zip(MATERIAL_LAYERS, picks))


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


csp_log = logging.getLogger("spbk.csp")
CSP_REPORT_MAX_BYTES = 8 * 1024
CSP_REPORTS_PER_MINUTE = 20


def _no_query(url) -> str:
    """Report URLs may carry visitors' query strings (e.g. a shared design): keep scheme, host and path."""
    if not isinstance(url, str):
        return ""
    if "://" not in url:
        return url[:80]  # keywords such as "inline" or "eval"
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}{parts.path}"[:200]


@csrf_exempt
@require_POST
def csp_report(request):
    """Browsers POST Content-Security-Policy violations here (the policy's report-uri). One log line
    each, read from the server logs while the policy is report-only. Capped per IP so a flood can't
    fill the logs; the body is never stored."""
    from studio.security import client_ip

    key = f"csp-report:{client_ip(request)}"
    if cache.get_or_set(key, 0, 60) >= CSP_REPORTS_PER_MINUTE:
        return HttpResponse(status=204)
    cache.incr(key)
    try:
        body = request.read(CSP_REPORT_MAX_BYTES + 1)
        report = json.loads(body) if len(body) <= CSP_REPORT_MAX_BYTES else {}
    except (ValueError, UnicodeDecodeError, OSError):
        report = {}
    r = report.get("csp-report", {}) if isinstance(report, dict) else {}
    if isinstance(r, dict) and r:
        csp_log.warning(
            "CSP violation: %s blocked %s on %s",
            str(r.get("effective-directive") or r.get("violated-directive", ""))[:60],
            _no_query(r.get("blocked-uri")),
            _no_query(r.get("document-uri")),
        )
    return HttpResponse(status=204)
