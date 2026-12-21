from django.shortcuts import get_object_or_404, render

from core import content
from core.jsonld import breadcrumbs_jsonld, faq_jsonld

from .guides import guide_for
from .models import PoolType


def cost_guide(request):
    types = content.pool_types()
    faq_list = content.faqs()
    return render(
        request,
        "catalog/cost_guide.html",
        {
            "pool_types": types,
            "any_price": any(t.price_from_kes for t in types),
            "stages": content.stages(),
            "faqs": faq_list,
            "jsonld": [
                faq_jsonld(faq_list),
                breadcrumbs_jsonld([("Home", "/"), ("Swimming pool cost in Kenya", request.path)]),
            ],
        },
    )


def pool_type_detail(request, slug):
    pool_type = get_object_or_404(PoolType, slug=slug, active=True)
    projects = pool_type.projects.published().select_related("county")[:6]
    faq_list = content.faqs()
    return render(
        request,
        "catalog/pool_type.html",
        {
            "pool_type": pool_type,
            "projects": projects,
            "other_types": [t for t in content.pool_types() if t.pk != pool_type.pk],
            "guide": guide_for(pool_type.slug),
            "stages": content.stages(),
            "faqs": faq_list,
            # No FAQPage markup here: the same questions are marked up on the home page and cost guide.
            "jsonld": [
                {
                    "@context": "https://schema.org",
                    "@type": "Service",
                    "name": pool_type.name,
                    "description": pool_type.blurb,
                    "areaServed": {"@type": "Country", "name": "Kenya"},
                    "provider": {"@type": "HomeAndConstructionBusiness", "name": request_site_name()},
                },
                breadcrumbs_jsonld([("Home", "/"), (pool_type.name, request.path)]),
            ],
        },
    )


def request_site_name() -> str:
    from core.models import SiteSettings

    return SiteSettings.load().business_name
