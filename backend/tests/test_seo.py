"""Phase C SEO (PLAN-IMPROVEMENTS.md #12–16): structured data, sitemap lastmod, internal links, bio links."""

import json
import re
from datetime import timedelta

import pytest
from django.utils import timezone

from areas.models import County
from catalog.models import PoolType
from portfolio.models import Project, ProjectImage

from .test_pages import make_project
from .test_studio import signed_in

pytestmark = pytest.mark.django_db


def jsonld_blocks(html: str) -> list[dict]:
    return [json.loads(b) for b in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, flags=re.S)]


def of_type(html: str, type_: str) -> list[dict]:
    return [b for b in jsonld_blocks(html) if b.get("@type") == type_]


# --- #12 business JSON-LD -----------------------------------------------------------------------

def test_business_has_share_image_and_no_price_range_without_prices(client):
    PoolType.objects.update(price_from_kes=None)
    [biz] = of_type(client.get("/").content.decode(), "HomeAndConstructionBusiness")
    assert biz["image"].startswith("http") and biz["image"].endswith(".png")
    assert "priceRange" not in biz
    assert "logo" not in biz  # no logo file from SPBK yet


def test_price_range_comes_from_lowest_real_price(client):
    PoolType.objects.update(price_from_kes=None)
    PoolType.objects.filter(slug="family-pool").update(price_from_kes=2_500_000)
    PoolType.objects.filter(slug="infinity-pool").update(price_from_kes=6_000_000)
    for path in ("/", "/design/", "/contact/"):
        [biz] = of_type(client.get(path).content.decode(), "HomeAndConstructionBusiness")
        assert biz["priceRange"] == "From KSh 2,500,000"


def test_price_on_request_alone_gives_no_price_range(client):
    PoolType.objects.update(price_from_kes=None, price_on_request=True)
    [biz] = of_type(client.get("/").content.decode(), "HomeAndConstructionBusiness")
    assert "priceRange" not in biz


# --- #13 sitemap lastmod ------------------------------------------------------------------------

def test_sitemap_lastmod_on_pools_projects_and_counties(client):
    make_project()
    County.objects.filter(slug="kwale").update(published=True, intro="Pools in Diani.")
    xml = client.get("/sitemap.xml").content.decode()
    for path in ("/pools/infinity-pool/", "/projects/karen-family-pool/", "/swimming-pool-builders/kwale/"):
        entry = re.search(rf"<url><loc>[^<]*{re.escape(path)}</loc>(.*?)</url>", xml, flags=re.S)
        assert entry and "<lastmod>" in entry.group(1), path


def test_studio_price_change_moves_pool_type_lastmod():
    pool = PoolType.objects.get(slug="family-pool")
    PoolType.objects.filter(pk=pool.pk).update(updated_at=timezone.now() - timedelta(days=30))
    pool.refresh_from_db()
    before = pool.updated_at
    pool.price_from_kes = 1_000_000
    pool.save()
    assert pool.updated_at > before


def test_photo_caption_edit_moves_project_lastmod(client):
    signed_in(client, "editor")
    project = make_project()
    photo = ProjectImage.objects.create(project=project, image="projects/stages/a.jpg", alt="Old", stage="shell")
    Project.objects.filter(pk=project.pk).update(updated_at=timezone.now() - timedelta(days=30))
    old = Project.objects.get(pk=project.pk).updated_at
    client.post(f"/studio/projects/{project.pk}/photos/{photo.pk}/", {"action": "alt", "alt": "Shell, Karen"})
    assert Project.objects.get(pk=project.pk).updated_at > old


# --- #14 ItemList and ImageObject ---------------------------------------------------------------

def test_projects_page_lists_published_projects(client):
    make_project()
    make_project(title="Second", slug="second")
    make_project(title="Hidden", slug="hidden", published=False)
    [items] = of_type(client.get("/projects/").content.decode(), "ItemList")
    urls = [i["url"] for i in items["itemListElement"]]
    assert len(urls) == 2 and all(u.startswith("http") for u in urls)
    assert any(u.endswith("/projects/second/") for u in urls) and not any("hidden" in u for u in urls)
    assert [i["position"] for i in items["itemListElement"]] == [1, 2]


def test_no_item_list_without_projects(client):
    assert of_type(client.get("/projects/").content.decode(), "ItemList") == []


def test_project_photos_are_image_objects_with_captions(client):
    project = make_project()
    ProjectImage.objects.create(project=project, image="projects/stages/a.jpg", alt="Steel going in, Karen",
                                stage="steel", width=1600, height=1200)
    ProjectImage.objects.create(project=project, image="projects/stages/b.jpg", alt="Filled", stage="finished")
    html = client.get("/projects/karen-family-pool/").content.decode()
    [graph] = [b for b in jsonld_blocks(html) if "@graph" in b]
    images = graph["@graph"]
    assert [i["@type"] for i in images] == ["ImageObject", "ImageObject"]
    assert images[0]["caption"] == "Steel going in, Karen" and images[0]["width"] == 1600
    assert images[0]["contentUrl"].startswith("http") and "width" not in images[1]


# --- #15 internal links -------------------------------------------------------------------------

def test_pool_type_page_links_other_types_and_cost_guide(client):
    html = client.get("/pools/family-pool/").content.decode()
    others = PoolType.objects.filter(active=True).exclude(slug="family-pool")
    assert others.exists()
    for t in others:
        assert f'href="/pools/{t.slug}/"' in html
    assert 'href="/swimming-pool-cost-kenya/"' in html


def test_other_pools_heading_hidden_when_only_one_type(client):
    PoolType.objects.exclude(slug="family-pool").update(active=False)
    html = client.get("/pools/family-pool/").content.decode()
    assert "Other pools we build" not in html and 'href="/swimming-pool-cost-kenya/"' in html


# --- #16 bio links in the Studio ----------------------------------------------------------------

def test_owner_sees_bio_links_with_utm(client, settings):
    settings.SITE_URL = "https://poolbuilders.co.ke"
    signed_in(client, "owner")
    html = client.get("/studio/more/").content.decode()
    for source in ("tiktok", "x"):
        link = f"https://poolbuilders.co.ke/design/?utm_source={source}&amp;utm_medium=bio"
        assert html.count(link) == 2  # shown, and on its copy button
    assert "Links for your bios" in html


def test_editor_does_not_see_bio_links(client):
    signed_in(client, "editor")
    html = client.get("/studio/more/").content.decode()
    assert "Links for your bios" not in html and "utm_source" not in html
