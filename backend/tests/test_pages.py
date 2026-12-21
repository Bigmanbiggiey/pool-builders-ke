import json
import re
from decimal import Decimal

import pytest

from areas.models import County
from catalog.models import PoolType
from core.models import SiteSettings
from faq.models import FAQ
from portfolio.models import Project
from portfolio.plan import plan_drawing

pytestmark = pytest.mark.django_db


def visible_text(html: str) -> str:
    html = re.sub(r"<script.*?</script>", "", html, flags=re.S)
    return re.sub(r"<[^>]+>", " ", html)


@pytest.mark.parametrize(
    "url", ["/", "/design/", "/faq/", "/contact/", "/privacy/", "/swimming-pool-cost-kenya/", "/pools/jacuzzi/", "/projects/"]
)
def test_pages_render_without_placeholders(client, url):
    r = client.get(url)
    assert r.status_code == 200
    text = visible_text(r.content.decode())
    assert not re.search(r"\[[^\]]*\]", text), "bracketed placeholder leaked onto the page"
    assert "DRAFT" not in text
    assert "{#" not in text and "{%" not in text, "template comment or tag leaked (multi-line {# #})"
    assert "None" not in text.split()


def test_seed_has_all_47_counties_and_8_stages(client):
    assert County.objects.count() == 47
    assert County.objects.filter(published=True).count() == 0
    assert "Excavation" in client.get("/").content.decode()


def test_trust_section_hidden_until_facts_exist(client):
    assert "Why trust SPBK" not in client.get("/").content.decode()
    s = SiteSettings.load()
    s.nca_reg_no = "NCA-123"
    s.warranty_years = 5
    s.save()
    html = client.get("/").content.decode()
    assert "Why trust SPBK" in html and "NCA reg. NCA-123" in html and "5 years" in html
    assert "Google reviews" not in html  # rating still empty


def test_unpublished_faq_drafts_stay_off_the_site(client):
    assert FAQ.objects.filter(published=False).exists()
    html = client.get("/faq/").content.decode()
    for draft in FAQ.objects.filter(published=False):
        assert draft.question not in html


def test_prices_show_only_when_set(client):
    html = client.get("/").content.decode()
    assert "From KSh" not in html and "Free quote" in html
    PoolType.objects.filter(slug="jacuzzi").update(price_from_kes=350000, build_time="about 2 weeks")
    html = client.get("/").content.decode()
    assert "From KSh 350,000" in html and "about 2 weeks" in html and "Starting prices" in html


def test_price_card_whatsapp_link_is_encoded(client):
    html = client.get("/").content.decode()
    assert "https://wa.me/254714855296?text=Hi%20SPBK%21%20I%20would%20like%20to%20know%20more%20about%3A%20Jacuzzi" in html
    assert 'data-lead="price_row"' in html


def test_jsonld_is_valid_and_safe(client):
    FAQ.objects.filter(published=True).update(answer="Ends with </script><b>x</b>")
    html = client.get("/").content.decode()
    blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, flags=re.S)
    data = [json.loads(b) for b in blocks]
    types = {d["@type"] for d in data}
    assert {"HomeAndConstructionBusiness", "FAQPage"} <= types
    assert "</script><b>" not in "".join(blocks)


def test_without_projects_home_links_real_tiktok_builds(client):
    html = client.get("/").content.decode()
    assert "tiktok.com/@poolbuilderske/video/7708976687869955349" in html


def make_project(**kw):
    defaults = dict(
        title="Karen family pool", slug="karen-family-pool", county=County.objects.get(name="Nairobi"),
        pool_type=PoolType.objects.get(slug="family-pool"), length_m=Decimal("8"), width_m=Decimal("4"),
        weeks_on_site=9, published=True,
    )
    defaults.update(kw)
    return Project.objects.create(**defaults)


def test_project_pages(client):
    make_project()
    make_project(title="Hidden", slug="hidden", published=False)
    assert client.get("/projects/hidden/").status_code == 404
    html = client.get("/projects/karen-family-pool/").content.decode()
    assert "8 × 4 m" in html and "9 weeks on site" in html and 'data-island="ProjectPlan"' in html
    listing = client.get("/projects/?type=family-pool").content.decode()
    assert "Karen family pool" in listing and "Hidden" not in listing
    assert "Karen family pool" in client.get("/").content.decode()


def test_county_page_only_when_published(client):
    assert client.get("/swimming-pool-builders/kwale/").status_code == 404
    County.objects.filter(slug="kwale").update(published=True, intro="Pools in Diani.")
    html = client.get("/swimming-pool-builders/kwale/").content.decode()
    assert "Swimming pool builders in Kwale" in html and "Pools in Diani." in html
    assert '/swimming-pool-builders/kwale/' in client.get("/").content.decode()


def test_sitemap_and_robots(client):
    sm = client.get("/sitemap.xml").content.decode()
    assert "/swimming-pool-cost-kenya/" in sm and "/pools/infinity-pool/" in sm
    robots = client.get("/robots.txt").content.decode()
    assert "Disallow: /studio/" in robots and "Sitemap:" in robots


def test_plausible_only_when_configured(client, settings):
    assert "plausible" not in client.get("/").content.decode()
    settings.PLAUSIBLE_DOMAIN = "poolbuilders.co.ke"
    assert 'data-domain="poolbuilders.co.ke"' in client.get("/").content.decode()


def test_plan_drawing_scales_to_project_size():
    plan = plan_drawing(Decimal("10"), Decimal("5"))
    assert [l["text"] for l in plan["labels"]] == ["10 m", "5 m"]
    assert plan_drawing(None, Decimal("4")) is None


def test_home_section_numbers_have_no_gaps(client):
    # Numbers come from a CSS counter over the sections actually rendered: with the trust block
    # hidden (no facts yet) there must be no hard-coded "05 —" left to skip over.
    html = client.get("/").content.decode()
    assert not re.search(r"\b0\d —", visible_text(html))
    assert html.count("eyebrow-n") == 6
    s = SiteSettings.load()
    s.nca_reg_no = "NCA-123"
    s.save()
    assert client.get("/").content.decode().count("eyebrow-n") == 7
    # The full-screen designer page has its own label, not a section number.
    assert "eyebrow-n" not in client.get("/design/").content.decode()


def test_favicon_and_share_tags(client):
    assert client.get("/favicon.ico").status_code == 200
    for url in ["/", "/faq/", "/swimming-pool-cost-kenya/"]:
        html = client.get(url).content.decode()
        og = re.search(r'<meta property="og:image" content="([^"]+)"', html)
        assert og and og.group(1).startswith(("http://", "https://")) and og.group(1).endswith(".png")
        assert '<meta name="twitter:card" content="summary_large_image">' in html
        assert 'rel="apple-touch-icon"' in html


def test_project_share_image_is_its_cover(client):
    p = make_project()
    p.cover = "projects/karen.webp"
    p.save()
    html = client.get("/projects/karen-family-pool/").content.decode()
    assert re.search(r'<meta property="og:image" content="https?://[^"]+/media/projects/karen\.webp"', html)


def test_cache_is_shared_between_workers(settings):
    # A per-process cache would multiply the lead rate limit by the gunicorn worker count.
    assert settings.CACHES["default"]["BACKEND"] == "django.core.cache.backends.db.DatabaseCache"


def test_fonts_are_self_hosted(client):
    # No third-party font requests (speed on mobile data, and visitors' IPs stay off Google).
    for url in ["/", "/faq/", "/studio/login/"]:
        html = client.get(url, follow=True).content.decode()
        assert "fonts.googleapis.com" not in html and "fonts.gstatic.com" not in html
    home = client.get("/").content.decode()
    assert re.search(r'<link rel="preload" href="[^"]*bricolage-grotesque[^"]*\.woff2" as="font" type="font/woff2" crossorigin>', home)
    # Islands reserve their space only when JavaScript runs.
    assert 'classList.add("js")' in home and "island-reserve" in home


def test_deferred_sections_hold_one_section_number(client):
    """A .cv-auto section's style containment scopes counters: it counts once, on itself (site.css)."""
    content = client.get("/").content.decode()
    sections = re.findall(r'<section[^>]*class="[^"]*\bcv-auto\b[^"]*".*?</section>', content, flags=re.S)
    assert sections
    for section in sections:
        assert section.count("eyebrow-n") <= 1


# --- Review fixes (2026-12-21) ---

def test_pool_type_pages_say_a_or_an(client):
    assert "Ask about an infinity pool" in client.get("/pools/infinity-pool/").content.decode()
    assert "Ask about a family pool" in client.get("/pools/family-pool/").content.decode()


def test_a_an_filter():
    from core.templatetags.spbk import a_an

    assert a_an("infinity pool") == "an infinity pool"
    assert a_an("jacuzzi") == "a jacuzzi"
    assert a_an("") == ""


@pytest.mark.parametrize("slug", [t for t in __import__("catalog.guides", fromlist=["GUIDES"]).GUIDES])
def test_every_pool_type_has_a_guide_and_its_page_uses_it(client, slug):
    from catalog.guides import GUIDES

    assert PoolType.objects.filter(slug=slug).exists(), "guide for a pool type that isn't seeded"
    html = client.get(f"/pools/{slug}/").content.decode()
    assert "Good for" in html and "Things to decide" in html and "How we build it" in html
    guide = GUIDES[slug]
    if guide["design"]:
        assert f'/design/?{guide["design"]}' in html.replace("&amp;", "&")
    else:
        assert "Send photos on WhatsApp" in html


def test_pool_page_has_no_duplicate_faq_markup(client):
    assert '"FAQPage"' not in client.get("/pools/plunge-pool/").content.decode()


def test_unpriced_cards_say_what_the_pool_is_best_for(client):
    html = client.get("/").content.decode()
    assert "Homes with children" in html and "Small gardens" in html
    PoolType.objects.filter(slug="family-pool").update(price_from_kes=2500000)
    html = client.get("/").content.decode()
    assert "From KSh 2,500,000" in html


def test_cost_guide_says_what_a_quote_needs(client):
    text = visible_text(client.get("/swimming-pool-cost-kenya/").content.decode())
    assert "What we need to quote" in text and "Ways to keep the cost down" in text


def test_tiktok_cards_draw_their_stage(client):
    html = client.get("/").content.decode()
    for label in ("EXCAVATION", "CONCRETE SHELL", "FILL", "BLUE WATER"):
        assert label in html


def test_contact_page_shows_the_ways_to_a_quote(client):
    text = visible_text(client.get("/contact/").content.decode())
    assert "The fastest way to a quote" in text and "Free consultation" in text


def test_missing_design_404_explains_saving(client):
    r = client.get("/d/Zz9yXw8vUt7s/?wait=6")  # retries used up
    assert r.status_code == 404
    assert "data-design-missing" in r.content.decode()
    assert "data-design-missing" not in client.get("/no-such-page/").content.decode()
