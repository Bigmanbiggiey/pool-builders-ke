"""Phase E signature moments (PLAN-IMPROVEMENTS.md #23, 25–27, 30): the markup each CSS effect needs."""

import html as htmllib
import re

import pytest

from areas.models import County

from .test_pages import make_project

pytestmark = pytest.mark.django_db


def home(client) -> str:
    return client.get("/").content.decode()


def test_lite_flag_set_before_anything_renders(client):
    head = home(client).split("</head>")[0]
    script = re.search(r"<script[^>]*>(.*?)</script>", head, flags=re.S).group(1)
    assert head.index(script) < head.index("<link rel=\"preload\"")
    for signal in ("saveData", "2g", "deviceMemory<=2", "hardwareConcurrency<=2", '"lite"', '"js"'):
        assert signal in script


def test_marker_on_one_conversation(client):
    assert '<span class="marker text-aqua">one conversation.</span>' in home(client)


def test_county_band_lists_every_county_twice_and_says_it_once(client):
    html = home(client)
    band = re.search(r"<div class=\"county-band\".*?</button>\s*</div>", html, flags=re.S).group(0)
    names = list(County.objects.order_by("name").values_list("name", flat=True))
    assert len(names) == 47
    lists = re.findall(r'<ul class="county-list">(.*?)</ul>', band, flags=re.S)
    assert len(lists) == 2
    for ul in lists:
        assert [htmllib.unescape(n) for n in re.findall(r"<li>(.*?)</li>", ul)] == names
    assert '<div class="county-viewport" aria-hidden="true">' in band
    assert "We build in all 47 counties of Kenya." in band
    assert 'aria-pressed="false"' in band and "Pause the moving county names" in band


def test_county_band_sits_between_hero_and_designer(client):
    html = home(client)
    assert html.index("</h1>") < html.index("data-county-band") < html.index('id="e-design"')


def test_fill_figure_is_decorative_and_in_the_shell_section(client):
    html = home(client)
    work = re.search(r'<section id="e-work".*?</section>', html, flags=re.S).group(0)
    assert '<figure class="fill-figure mb-9" aria-hidden="true">' in work
    assert 'class="fill-water"' in work and 'clip-path="url(#fill-shell)"' in work


def test_project_cards_and_hero_are_marked_for_the_morph(client):
    project = make_project(cover="projects/cover.jpg", cover_alt="Finished pool")
    listing = client.get("/projects/").content.decode()
    assert f'href="{project.get_absolute_url()}" class="relative block aspect-[4/5] bg-[#DCE7EE]" data-vt-photo' in listing
    detail = client.get(project.get_absolute_url()).content.decode()
    assert 'id="project-hero"' in detail and "vt-project-photo" in detail
    head = detail.split("</head>")[0]
    assert '<link rel="expect" href="#project-hero" blocking="render">' in head


def test_no_render_block_without_a_project_photo(client):
    project = make_project()
    detail = client.get(project.get_absolute_url()).content.decode()
    assert 'rel="expect"' not in detail and 'id="project-hero"' not in detail


def test_no_inline_styles_on_public_pages(client):
    """Morph names come from script (lib/moments.ts), so a later CSP needn't allow inline styles."""
    make_project(cover="projects/cover.jpg")
    for path in ("/", "/projects/", "/projects/karen-family-pool/", "/design/"):
        assert 'style="' not in client.get(path).content.decode(), path
