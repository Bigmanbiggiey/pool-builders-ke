"""Material studio (PLAN-3D.md, phase J): the pitch catalogue, what the designer gets, share links,
and managing it in Studio."""

import json
import re

import pytest
from django.urls import reverse

from catalog.models import Look, MaterialOption
from core.content import materials
from core.designer import parse_design

from .test_studio import signed_in

pytestmark = pytest.mark.django_db


def test_pitch_catalogue_is_loaded():
    counts = {layer: MaterialOption.objects.filter(layer=layer).count() for layer, _ in MaterialOption.LAYERS}
    assert counts == {"finish": 7, "waterline": 5, "coping": 5, "decking": 6, "glow": 4}
    assert Look.objects.count() == 6
    # Every finish says what colour the water takes.
    assert not MaterialOption.objects.filter(layer="finish", water="").exists()


def test_designer_gets_active_options_and_whole_looks_only():
    granite = MaterialOption.objects.get(layer="coping", key="granite")
    granite.active = False
    granite.save()
    props = materials()
    assert "granite" not in [o["key"] for o in props["layers"]["coping"]]
    # Naivasha and Westlands use granite coping: hidden with it.
    assert {l["key"] for l in props["looks"]} == {"diani", "lamu", "karen", "mara"}
    diani = next(l for l in props["looks"] if l["key"] == "diani")
    assert diani == {"key": "diani", "name": "Diani", "line": "White sand, turquoise water.", "dusk": False,
                     "finish": "white-plaster", "waterline": "turquoise-mosaic", "coping": "coral-stone",
                     "decking": "coral-stone", "glow": "warm"}


def test_no_options_means_no_studio():
    MaterialOption.objects.update(active=False)
    assert materials() is None


def test_design_page_sends_the_catalogue_with_the_page(client):
    html = client.get(reverse("core:design")).content.decode()
    data = json.loads(re.search(r'<script id="designer-props" type="application/json">(.*?)</script>', html, re.S).group(1))
    assert [o["key"] for o in data["materials"]["layers"]["finish"]][:2] == ["white-plaster", "ocean-quartz"]
    assert len(data["materials"]["looks"]) == 6


def test_share_link_carries_the_picks():
    d = parse_design({"shape": "rectangle", "size": "family", "x": "steps", "m": "white-plaster,none,coral-stone,cabro,warm"})
    assert d.materials == ("white-plaster", "none", "coral-stone", "cabro", "warm")
    assert d.query.endswith("&m=white-plaster,none,coral-stone,cabro,warm")
    # Wrong count or odd characters: ignored.
    assert parse_design({"m": "a,b"}).materials is None
    assert parse_design({"m": "a,b,c,d,<x>"}).materials is None
    assert parse_design({"shape": "rectangle"}).query == "shape=rectangle&size=family&x=steps,deck"


def test_design_page_drops_picks_the_catalogue_does_not_have(client):
    ok = client.get(reverse("core:design") + "?shape=rectangle&m=white-plaster,none,coral-stone,cabro,warm")
    assert ok.context["shared"].materials
    stale = client.get(reverse("core:design") + "?shape=rectangle&m=gold-leaf,none,coral-stone,cabro,warm")
    assert stale.context["shared"].materials is None


def test_editor_manages_the_catalogue(client):
    signed_in(client, "editor")
    page = client.get(reverse("studio:materials"))
    assert page.status_code == 200
    assert "Coral stone" in page.content.decode()
    option = MaterialOption.objects.get(layer="decking", key="cabro")
    r = client.post(reverse("studio:material_edit", args=[option.pk]),
                    {"name": "Cabro blocks", "line": "Warm brown paving.", "colour": "#B7A189", "pattern": "brick", "order": 2})
    assert r.status_code == 302
    option.refresh_from_db()
    assert (option.name, option.active) == ("Cabro blocks", False)  # unticked box = hidden


def test_new_finish_needs_a_water_colour_and_a_free_id(client):
    signed_in(client, "editor")
    url = reverse("studio:material_new") + "?layer=finish"
    r = client.post(url, {"name": "Black glass", "colour": "#111111", "pattern": "mosaic", "order": 9, "active": "on", "key": "white-plaster"})
    errors = r.context["form"].errors
    assert "water" in errors and "key" in errors
    r = client.post(url, {"name": "Black glass", "colour": "#111111", "water": "#0A3A50", "pattern": "mosaic", "order": 9, "active": "on", "key": "black-glass"})
    assert r.status_code == 302
    assert MaterialOption.objects.get(key="black-glass").layer == "finish"


def test_signed_out_visitors_cannot_open_it(client):
    r = client.get(reverse("studio:materials"))
    assert r.status_code == 302 and reverse("studio:login") in r["Location"]
