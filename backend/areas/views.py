from django.shortcuts import get_object_or_404, render

from core import content
from core.jsonld import breadcrumbs_jsonld

from .models import County


def county_detail(request, slug):
    county = get_object_or_404(County, slug=slug, published=True)
    return render(
        request,
        "areas/county.html",
        {
            "county": county,
            "projects": county.projects.published().select_related("pool_type")[:6],
            "pool_types": content.pool_types(),
            "jsonld": [breadcrumbs_jsonld([("Home", "/"), (f"Pool builders in {county.name}", request.path)])],
        },
    )
