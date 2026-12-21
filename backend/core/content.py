"""Queries shared by several pages."""

from areas.models import County
from catalog.models import BuildStage, Look, MaterialOption, PoolType
from faq.models import FAQ
from portfolio.models import NamedClient, Project, Testimonial

# Top build videos from @poolbuilderske (read 2026-12-15); shown while no projects are published.
# "art" is the stage the card draws (partials/tiktok_art.html). "thumb", a static path, replaces the
# drawing with a still from the video. TODO(SPBK): stills, with their permission.
TIKTOK_BUILDS = [
    {"id": "7708976687869955349", "caption": "POV: You thought building a swimming pool was just digging a hole", "art": "shell"},
    {"id": "7700454006862204161", "caption": "Excavation", "art": "dig"},
    {"id": "7684173740241865992", "caption": "Filling up another dream pool", "art": "fill"},
    {"id": "7688774822658100498", "caption": "Our most-watched build video", "art": "full"},
]


def stages():
    return list(BuildStage.objects.all())


def pool_types():
    return list(PoolType.objects.filter(active=True))


def featured_projects(limit=4):
    return list(
        Project.objects.published().select_related("county", "pool_type").order_by("-featured", "-completed_on")[:limit]
    )


def testimonials(limit=3):
    return list(Testimonial.objects.published().filter(consent_given=True).select_related("county", "pool_type")[:limit])


def named_clients():
    return list(NamedClient.objects.filter(permission_given=True))


def featured_counties():
    return list(County.objects.filter(featured=True).order_by("region", "name"))


def county_names():
    """All counties (the seeded 47), for the home page marquee. Coverage of all 47 is a confirmed fact."""
    return list(County.objects.order_by("name").values_list("name", flat=True))


def faqs(home_only=False):
    qs = FAQ.objects.filter(published=True)
    if home_only:
        qs = qs.filter(show_on_home=True)
    return list(qs)


def materials():
    """The material studio's catalogue for the designer: active options by layer, and the looks
    whose every part is still shown. Empty layers hide their row; no options hides the studio."""
    layers = {key: [] for key, _ in MaterialOption.LAYERS}
    for option in MaterialOption.objects.filter(active=True):
        layers[option.layer].append(option.as_prop())
    looks = []
    for look in Look.objects.filter(active=True).select_related("finish", "waterline", "coping", "decking", "glow"):
        if all(p.active for p in look.parts()):
            looks.append({"key": look.key, "name": look.name, "line": look.line, "dusk": look.dusk,
                          **{f: getattr(look, f).key for f in ("finish", "waterline", "coping", "decking", "glow")}})
    if not any(layers.values()):
        return None
    return {"layers": layers, "looks": looks}

