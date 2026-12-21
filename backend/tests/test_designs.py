"""Saved designs (phase K): the save API, the design page and its PDF sheet, the lead's link."""

import base64
import io

import pytest
from PIL import Image

from designs.api import DesignRateThrottle
from designs.models import PoolDesign
from designs.spec import garden_summary
from leads.models import Lead

pytestmark = pytest.mark.django_db
URL = "/api/designs/"
CODE = "Ab3dEf6hJk9m"
ORIGIN = {"HTTP_ORIGIN": "http://testserver"}


@pytest.fixture(autouse=True)
def _media(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    settings.STORAGES = {**settings.STORAGES, "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"}}


def picture(fmt="PNG", size=(1600, 1000)) -> str:
    out = io.BytesIO()
    Image.new("RGB", size, (41, 182, 216)).save(out, fmt)
    return f"data:image/{fmt.lower()};base64," + base64.b64encode(out.getvalue()).decode()


def save(client, **body):
    payload = {"code": CODE, "query": "shape=l-shape&size=large&x=steps,deck", **body}
    return client.post(URL, payload, content_type="application/json", **ORIGIN)


def test_saves_the_canonical_design(client):
    r = save(client, query="x=deck&shape=l-shape&size=large&bogus=1")
    assert r.status_code == 201
    assert r.json() == {"code": CODE, "url": f"/d/{CODE}/"}
    assert PoolDesign.objects.get(code=CODE).query == "shape=l-shape&size=large&x=deck"


@pytest.mark.parametrize("body", [{"code": "short"}, {"code": "Ab3dEf6hJk9m!"}, {"query": "nothing=1"}, {"query": 5}])
def test_refuses_bad_codes_and_non_designs(client, body):
    assert save(client, **body).status_code == 400
    assert not PoolDesign.objects.exists()


def test_only_from_this_site(client):
    payload = {"code": CODE, "query": "shape=rectangle"}
    assert client.post(URL, payload, content_type="application/json").status_code == 403
    assert client.post(URL, payload, content_type="application/json", HTTP_ORIGIN="https://evil.example").status_code == 403
    assert client.post(URL, payload, content_type="application/json", HTTP_REFERER="http://testserver/design/").status_code == 201


def test_picture_is_re_encoded_and_capped(client):
    assert save(client, picture=picture()).status_code == 201
    d = PoolDesign.objects.get(code=CODE)
    with Image.open(d.picture.path) as img:
        assert (img.format, img.width, img.height) == ("JPEG", 1200, 750)


@pytest.mark.parametrize("bad", [
    "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
    "data:image/png;base64,bm90IGFuIGltYWdl",  # not an image
    "data:image/png;base64,!!!",
    "x" * 10,
])
def test_refuses_bad_pictures(client, bad):
    assert save(client, picture=bad).status_code == 400


def test_refuses_huge_pictures(client):
    assert save(client, picture=picture(size=(5000, 10))).status_code == 400


def test_saving_again_adds_the_picture_but_never_changes_the_design(client):
    assert save(client).status_code == 201
    assert save(client, picture=picture("JPEG")).status_code == 200
    assert PoolDesign.objects.get(code=CODE).picture
    assert save(client, query="shape=rectangle").status_code == 409


def test_rate_limited(client, monkeypatch):
    monkeypatch.setitem(DesignRateThrottle.THROTTLE_RATES, "designs", "2/hour")
    codes = ["A" * 11 + c for c in "123"]
    assert [save(client, code=c).status_code for c in codes] == [201, 201, 429]


def test_design_page(client):
    q = "shape=custom&c=0,0;9,0;9,6;6,6;6,2;3,2;3,6;0,6;s7&x=steps,lights&d=slope-1-1.8&u=hotel&g=20x18:6,9:45:1:h10,4.5;t17,15;g3,18"
    assert save(client, query=q, picture=picture()).status_code == 201
    r = client.get(f"/d/{CODE}/")
    html = r.content.decode()
    assert r.status_code == 200
    assert '<meta name="robots" content="noindex">' in html
    assert f"/media/designs/{CODE}" in html and 'property="og:image"' in html
    for text in ["A custom-shape pool, about 42 m², fits in 9 × 6 m", "A hotel or business", "1.0 m to 1.8 m",
                 "Garden sketch", "20 × 18 m plot, house, 1 tree, gate, boundary wall", "Download PDF", "Open in the designer"]:
        assert text in html
    # The WhatsApp button carries the design's own link.
    assert f"My%20design%3A%20http%3A//testserver/d/{CODE}/" in html or f"My%20design%3A%20http%3A%2F%2Ftestserver%2Fd%2F{CODE}%2F" in html
    assert 'href="/design/?shape=custom&amp;c=' in html


def test_print_link_asks_the_page_to_print(client):
    save(client)
    assert 'name="spbk-print"' in client.get(f"/d/{CODE}/?print=1").content.decode()
    assert 'name="spbk-print"' not in client.get(f"/d/{CODE}/").content.decode()


def test_unknown_design_waits_a_little_then_404s(client):
    r = client.get(f"/d/{CODE}/?wait=0&print=1")
    assert r.status_code == 404
    assert 'http-equiv="refresh" content="1;url=?wait=1&amp;print=1"' in r.content.decode()
    assert 'http-equiv="refresh"' not in client.get(f"/d/{CODE}/?wait=6").content.decode()
    assert client.get(f"/d/{CODE}/").status_code == 404
    assert client.get("/d/nope/?wait=0").status_code == 404


def test_lead_links_to_its_design(client):
    save(client)
    r = client.post("/api/leads/", {"source": "designer", "design_code": CODE}, content_type="application/json")
    assert r.status_code == 201
    assert Lead.objects.get().design.code == CODE
    assert client.post("/api/leads/", {"source": "designer", "design_code": "bad code"}, content_type="application/json").status_code == 400


def test_garden_summary_matches_the_designer():
    assert garden_summary("20x18:6,9:45:1:h10,4.5;t17,15;g3,18") == "20 × 18 m plot, house, 1 tree, gate, boundary wall"
    assert garden_summary("30x25:2,2:0:0:t1,1;t2,2;g0,5;g9,25") == "30 × 25 m plot, 2 trees, 2 gates"
