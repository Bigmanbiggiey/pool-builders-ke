from django.shortcuts import get_object_or_404, render

from areas.models import County
from catalog.models import PoolType
from core import content
from core.jsonld import breadcrumbs_jsonld, project_images_jsonld, project_list_jsonld

from .models import Project
from .plan import plan_drawing


def project_list(request):
    projects = Project.objects.published().select_related("county", "pool_type")
    type_slug = request.GET.get("type", "")
    county_slug = request.GET.get("county", "")
    if type_slug:
        projects = projects.filter(pool_type__slug=type_slug)
    if county_slug:
        projects = projects.filter(county__slug=county_slug)
    projects = list(projects)
    published = Project.objects.published()
    return render(
        request,
        "portfolio/list.html",
        {
            "projects": projects,
            "types": PoolType.objects.filter(projects__in=published).distinct(),
            "counties": County.objects.filter(projects__in=published).distinct(),
            "type_slug": type_slug,
            "county_slug": county_slug,
            "tiktok_builds": content.TIKTOK_BUILDS,
            "jsonld": [
                project_list_jsonld(projects),
                breadcrumbs_jsonld([("Home", "/"), ("Projects", "/projects/")]),
            ],
        },
    )


def project_detail(request, slug):
    project = get_object_or_404(Project.objects.published().select_related("county", "pool_type"), slug=slug)
    images = list(project.images.all())
    before, after = project.before_image, project.after_image
    stage_items = [
        {"title": img.get_stage_display(), "image": img.image.url, "alt": img.alt}
        for img in images
        if not img.is_before and not img.is_after
    ]
    return render(
        request,
        "portfolio/detail.html",
        {
            "project": project,
            "images": images,
            "plan_props": plan_drawing(project.length_m, project.width_m),
            "before_after_props": (
                {
                    "before": {"src": before.image.url, "alt": before.alt},
                    "after": {"src": after.image.url, "alt": after.alt},
                }
                if before and after
                else None
            ),
            "stages_props": {"steps": stage_items} if stage_items else None,
            "jsonld": [
                breadcrumbs_jsonld([("Home", "/"), ("Projects", "/projects/"), (project.title, request.path)]),
                project_images_jsonld(project, images),
            ],
        },
    )
