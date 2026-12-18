"""Starter content. Only facts confirmed from SPBK's own TikTok/X are published;
everything else is seeded as an unpublished draft or left empty for SPBK to fill in."""

from django.db import migrations
from django.utils.text import slugify

COUNTIES = [
    (1, "Mombasa", "coast"), (2, "Kwale", "coast"), (3, "Kilifi", "coast"), (4, "Tana River", "coast"),
    (5, "Lamu", "coast"), (6, "Taita-Taveta", "coast"), (7, "Garissa", "north_eastern"),
    (8, "Wajir", "north_eastern"), (9, "Mandera", "north_eastern"), (10, "Marsabit", "eastern"),
    (11, "Isiolo", "eastern"), (12, "Meru", "eastern"), (13, "Tharaka-Nithi", "eastern"),
    (14, "Embu", "eastern"), (15, "Kitui", "eastern"), (16, "Machakos", "eastern"),
    (17, "Makueni", "eastern"), (18, "Nyandarua", "central"), (19, "Nyeri", "central"),
    (20, "Kirinyaga", "central"), (21, "Murang'a", "central"), (22, "Kiambu", "central"),
    (23, "Turkana", "rift_valley"), (24, "West Pokot", "rift_valley"), (25, "Samburu", "rift_valley"),
    (26, "Trans Nzoia", "rift_valley"), (27, "Uasin Gishu", "rift_valley"),
    (28, "Elgeyo-Marakwet", "rift_valley"), (29, "Nandi", "rift_valley"), (30, "Baringo", "rift_valley"),
    (31, "Laikipia", "rift_valley"), (32, "Nakuru", "rift_valley"), (33, "Narok", "rift_valley"),
    (34, "Kajiado", "rift_valley"), (35, "Kericho", "rift_valley"), (36, "Bomet", "rift_valley"),
    (37, "Kakamega", "western"), (38, "Vihiga", "western"), (39, "Bungoma", "western"),
    (40, "Busia", "western"), (41, "Siaya", "nyanza"), (42, "Kisumu", "nyanza"),
    (43, "Homa Bay", "nyanza"), (44, "Migori", "nyanza"), (45, "Kisii", "nyanza"),
    (46, "Nyamira", "nyanza"), (47, "Nairobi", "nairobi"),
]

# Shown on the home page "Where we build" chips (label = what people search for).
FEATURED = {
    "Nairobi": "Nairobi", "Kiambu": "Kiambu", "Kajiado": "Kajiado", "Machakos": "Machakos",
    "Nakuru": "Nakuru & Naivasha", "Laikipia": "Nanyuki", "Nyeri": "Nyeri", "Mombasa": "Mombasa",
    "Kwale": "Diani", "Kilifi": "Kilifi & Malindi", "Kisumu": "Kisumu", "Uasin Gishu": "Eldoret",
}

STAGES = [
    (1, "Design & site visit", "We walk the site with you and draw the pool before anything is dug."),
    (2, "Excavation", "The pool is marked out and dug to its shape and depth."),
    (3, "Hardcore & base", "A compacted base gives the shell solid ground to sit on."),
    (4, "Steel reinforcement", "A steel cage through floor and walls: the strength inside the concrete."),
    (5, "Concrete shell", "Walls rising. Strength taking shape."),
    (6, "Plumbing & filtration", "Pipes, pump and filter keep the water clean and moving."),
    (7, "Plaster & tiles", "Plastered and finished with tiles and coping."),
    (8, "Fill & handover", "Filling up another dream pool. Tested and ready to swim."),
]

POOL_TYPES = [
    ("Family pool", "Easy steps, a shallow end and room for the kids to play.", "aqua"),
    ("Infinity pool", "A vanishing edge for sites with a view.", "coral"),
    ("Plunge pool", "Big refreshment for a small garden.", "sand"),
    ("Hotel & commercial pool", "Pools for hotels, resorts, clubs and schools.", "aqua"),
    ("Jacuzzi", "Built-in and warm, alone or beside the pool.", "coral"),
    ("Renovation", "Re-plaster, re-tile, new filtration: a tired pool made new.", "sand"),
]

# (question, answer, published). Unconfirmed answers stay unpublished until SPBK confirms them.
FAQS = [
    ("How much does a swimming pool cost in Kenya?",
     "It depends on the size, shape, finishes and the site. Tell us what you have in mind on WhatsApp "
     "and you get a free quote after a free consultation.", True),
    ("Do you build outside Nairobi?", "Yes. We build in all 47 counties of Kenya.", True),
    ("What do you build?",
     "Residential and family pools, infinity pools, hotel and commercial pools, jacuzzis, renovations, "
     "filtration systems and pool plumbing. We design, excavate, build and finish, from start to splash.", True),
    ("How long does it take to build a pool?",
     "DRAFT for SPBK: typical weeks from excavation to fill for a family pool.", False),
    ("Do I need approvals before you dig?",
     "DRAFT for SPBK: which county and NCA approvals SPBK handles, and their cost.", False),
    ("Is there a warranty?", "DRAFT for SPBK: warranty length and what it covers.", False),
    ("Do you look after the pool after handover?",
     "DRAFT for SPBK: maintenance plans and their monthly price, if offered.", False),
]


def seed(apps, schema_editor):
    County = apps.get_model("areas", "County")
    for code, name, region in COUNTIES:
        County.objects.update_or_create(
            code=code,
            defaults={
                "name": name,
                "slug": slugify(name.replace("'", "")),
                "region": region,
                "featured": name in FEATURED,
                "towns": FEATURED.get(name, ""),
            },
        )

    BuildStage = apps.get_model("catalog", "BuildStage")
    for order, title, description in STAGES:
        BuildStage.objects.update_or_create(order=order, defaults={"title": title, "description": description})

    PoolType = apps.get_model("catalog", "PoolType")
    for i, (name, blurb, tint) in enumerate(POOL_TYPES):
        PoolType.objects.update_or_create(
            slug=slugify(name.replace("&", "and")),
            defaults={"name": name, "blurb": blurb, "tint": tint, "order": i},
        )

    FAQ = apps.get_model("faq", "FAQ")
    for i, (q, a, published) in enumerate(FAQS):
        FAQ.objects.update_or_create(question=q, defaults={"answer": a, "order": i, "published": published})

    SiteSettings = apps.get_model("core", "SiteSettings")
    SiteSettings.objects.get_or_create(pk=1)


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0001_initial"),
        ("areas", "0001_initial"),
        ("catalog", "0001_initial"),
        ("faq", "0001_initial"),
    ]

    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
