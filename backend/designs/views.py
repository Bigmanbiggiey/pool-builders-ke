from django.http import Http404
from django.shortcuts import render
from django.urls import reverse

from core.models import SiteSettings

from .models import CODE, PoolDesign
from .spec import read, spec_of

# A page opened in the same moment the design is saved (Save as PDF opens it at once) waits a
# little for the save to land, then gives up.
WAIT_TRIES = 6


def design_page(request, code):
    design = PoolDesign.objects.filter(code=code).first() if CODE.match(code) else None
    if design is None:
        tries = request.GET.get("wait", "")
        if CODE.match(code) and tries.isdigit() and int(tries) < WAIT_TRIES:
            nxt = f"?wait={int(tries) + 1}" + ("&print=1" if request.GET.get("print") else "")
            return render(request, "designs/waiting.html", {"next": nxt}, status=404)
        raise Http404
    shared = read(design.query)
    if shared is None:  # rules tightened since it was saved
        raise Http404
    site = SiteSettings.load()
    spec = spec_of(shared)
    url = request.build_absolute_uri(design.get_absolute_url())
    return render(request, "designs/detail.html", {
        "design": design,
        "spec": spec,
        "shared": shared,
        "page_url": url,
        "message": spec.message(url),
        "designer_url": f"{reverse('core:design')}?{shared.query}",
        "plan": plan_svg(shared),
        "auto_print": request.GET.get("print") == "1",
        "site": site,
    })


def plan_svg(shared) -> dict:
    """The pool's outline for the page's plan: an SVG path in metres, with a margin."""
    from core.custom_shape import rounded
    from core.pool_metrics import outline

    pts = rounded(shared.custom, 8) if shared.custom else outline(shared.shape, shared.length, shared.width, 16)
    m = 0.6
    path = "M" + " L".join(f"{x:.2f} {y:.2f}" for x, y in pts) + " Z"
    return {"path": path, "box": f"{-m} {-m} {shared.length + 2 * m:g} {shared.width + 2 * m:g}",
            "length": f"{shared.length:g}", "width": f"{shared.width:g}"}
