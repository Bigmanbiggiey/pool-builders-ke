"""Phase D: shareable designs, the phone header, the WhatsApp toast region, swipe cards, 404."""

import html
import re
from urllib.parse import parse_qs, urlparse

import pytest
from django.http import QueryDict

from core.designer import parse_design

pytestmark = pytest.mark.django_db


def og(content: str, prop: str) -> str:
    m = re.search(rf'<meta property="{prop}" content="([^"]*)"', content)
    assert m, prop
    return html.unescape(m.group(1))


def q(s: str) -> QueryDict:
    return QueryDict(s)


# ---------- the shared link, read the same way as lib/designer.ts ----------

def test_plain_visit_is_not_a_shared_design():
    assert parse_design(q("")) is None
    assert parse_design(q("utm_source=tiktok")) is None


def test_shared_design_round_trips():
    d = parse_design(q("shape=l-shape&size=family&x=jacuzzi,deck"))
    assert (d.shape, d.length, d.width, d.extras) == ("l-shape", 8, 4, ("jacuzzi", "deck"))
    assert d.query == "shape=l-shape&size=family&x=jacuzzi,deck"
    assert d.title == "An L-shape pool, about 8 × 4 m"
    custom = parse_design(q("shape=infinity&l=9.5&w=4&x="))
    assert custom.size_label == "Custom"
    assert custom.extras == ()
    assert custom.query == "shape=infinity&l=9.5&w=4&x="
    assert custom.title == "An infinity-edge pool, about 9.5 × 4 m"


def test_shared_design_falls_back_to_defaults():
    d = parse_design(q("shape=oval&size=huge&x=slide,lights"))
    assert (d.shape, d.length, d.width, d.extras) == ("rectangle", 8, 4, ("lights",))
    assert parse_design(q("l=abc&w=4")).length == 8
    assert parse_design(q("l=inf&w=4")).length == 8
    big = parse_design(q("l=40&w=30"))
    assert (big.length, big.width) == (25, 12)
    narrow = parse_design(q("l=5&w=9"))  # width never past length
    assert (narrow.length, narrow.width) == (5, 5)
    # rounds half up like Math.round, so the server and the island agree
    assert parse_design(q("l=9.25&w=4")).length == 9.5
    assert parse_design(q("size=plunge")).extras == ("steps", "deck")


def test_design_page_previews_a_shared_link(client):
    r = client.get("/design/?shape=l-shape&l=9.5&w=4&x=jacuzzi,steps")
    content = r.content.decode()
    assert og(content, "og:title") == "An L-shape pool, about 9.5 × 4 m"
    assert og(content, "og:description").startswith("With Jacuzzi, Steps. ")
    assert og(content, "og:url").endswith("/design/?shape=l-shape&l=9.5&w=4&x=jacuzzi,steps")
    # canonical stays the plain page: every shared variant is the same page for search engines
    assert re.search(r'<link rel="canonical" href="[^"?]*/design/">', content)
    # no-JS fallback names the design and sends the same WhatsApp text the island writes
    assert "SHARED DESIGN" in content
    link = re.search(r'<a href="(https://wa\.me/[^"]+)"[^>]*>Send this design on WhatsApp', content)
    text = parse_qs(urlparse(html.unescape(link.group(1))).query)["text"][0]
    assert "Shape: L-shape" in text
    assert "Size: Custom, about 9.5 × 4 m" in text
    assert "Extras: Jacuzzi, Steps" in text


def test_design_page_without_a_shared_link_keeps_the_default_preview(client):
    content = client.get("/design/").content.decode()
    assert "SHARED DESIGN" not in content
    assert og(content, "og:title").startswith("Swimming Pool Builders Kenya")
    assert og(content, "og:url").endswith("/design/")


# ---------- header, toast region, swipe cards ----------

def test_phone_header_menu_works_without_javascript(client):
    content = client.get("/").content.decode()
    assert 'popovertarget="site-menu"' in content
    assert re.search(r'<ul id="site-menu" popover\b', content)
    assert content.count('<nav aria-label="Main"') == 1  # one navigation tree at every size
    # anchors clear the 56 px sticky header on phones
    assert not re.search(r"(?<!md:)scroll-mt-4", content)
    assert content.count("scroll-mt-20 md:scroll-mt-4") >= 5


def test_toast_region_carries_the_phone_number(client):
    content = client.get("/faq/").content.decode()
    m = re.search(r'<div id="toasts" role="region" aria-label="Notifications" data-phone="([^"]+)" data-tel="(\d+)">', content)
    assert m and m.group(1) == "0714 855 296" and m.group(2) == "254714855296"
    assert 'aria-live="polite"' in content


def test_price_cards_swipe_on_home_only(client):
    assert "price-swipe" in client.get("/").content.decode()
    assert "price-swipe" not in client.get("/swimming-pool-cost-kenya/").content.decode()


# ---------- 404 ----------

def test_404_is_playful_but_still_a_404(client):
    r = client.get("/no-such-page/")
    assert r.status_code == 404
    content = r.content.decode()
    assert "This pool has been drained." in content
    assert 'href="/design/"' in content
    assert 'data-lead="cta"' in content and "https://wa.me/254714855296" in content
    assert ">Home</a>" in content
