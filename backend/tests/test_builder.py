"""The builder view in Studio (phase L): measurements, quantities, builder settings, the job sheet,
and the builder's private files on a lead."""

import io
from pathlib import Path

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from catalog.models import Look
from core.pool_metrics import Depth, builder_metrics
from designs.builder import builder_view
from designs.models import PoolDesign
from designs.spec import read
from leads.models import LeadFile
from studio.models import BuilderSettings

from .test_studio import a_lead, signed_in

pytestmark = pytest.mark.django_db
SAME = Depth("same", 1.2, 1.2)


@pytest.fixture(autouse=True)
def _private(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path / "media"
    settings.PRIVATE_ROOT = tmp_path / "private"


# ---------- Measurements ----------

def test_measurements_by_hand():
    m = builder_metrics("rectangle", 8, 4, SAME, ["steps", "deck"], margin=0.5, turnover=6)
    assert (m.volume, m.litres, m.surface) == pytest.approx((38.4, 38_400, 32))
    assert m.floor == pytest.approx(32) and m.walls == pytest.approx(28.8)  # 24 m round × 1.2 m
    assert m.finish == pytest.approx(60.8)
    assert (m.waterline, m.coping) == pytest.approx((24, 24))
    assert m.deck == pytest.approx(11 * 7 - 32)  # 1.5 m drawn deck round an 8 × 4 m pool
    assert m.dig == pytest.approx(9 * 5 * 1.7)  # 0.5 m wider all round and deeper
    assert m.pump == pytest.approx(6.4)  # 38.4 m³ every 6 hours
    assert (m.steps, m.step_rise) == (3, 0.3)


def test_sloping_floor_and_walls_follow_the_deep_end():
    m = builder_metrics("rectangle", 10, 5, Depth("deep", 1.2, 2.4), [])
    # Walls: long sides 1.2·5 + 1.8·3 + 2.4·2 each, ends 1.2·5 and 2.4·5.
    assert m.walls == pytest.approx(2 * 16.2 + 18)
    assert m.floor == pytest.approx(5 * (5 + 3 * (1 + 0.4 ** 2) ** 0.5 + 2), rel=1e-4)
    assert (m.deck, m.dig, m.pump) == (None, None, None)


def test_infinity_edge_has_no_coping_on_its_far_side():
    m = builder_metrics("infinity", 8, 4, SAME, [])
    assert (m.waterline, m.coping) == pytest.approx((24, 20))


def test_builder_deck_width_and_jacuzzi():
    m = builder_metrics("rectangle", 8, 4, SAME, ["deck", "jacuzzi"], deck_width=2)
    # The deck reaches past the jacuzzi (x from -3.1) and is 2 m wide elsewhere; the tub is cut out.
    assert m.deck == pytest.approx((10 + 3.1) * 8 - 32 - 3.14159265, rel=1e-6)


# ---------- The view: settings stay out until set ----------

def design(query: str):
    return read(query)


def test_rows_wait_for_the_builders_own_figures():
    v = builder_view(design("shape=rectangle&size=family&x=steps,deck"))
    labels = [r[0] for r in v.measurements]
    assert "Digging" not in labels and "Suggested pump flow" not in labels
    assert v.missing == ["extra-dig margin (for the digging volume)", "turnover hours (for the pump flow)"]
    assert ("Deck", "45.0 m²", "1.5 m wide, as drawn in 3D") in v.measurements
    s = BuilderSettings.load()
    s.extra_dig_margin, s.turnover_hours, s.deck_width = 0.5, 6, 2
    s.save()
    v = builder_view(design("shape=rectangle&size=family&x=steps,deck"))
    assert ("Digging", "76.5 m³", "with your 0.5 m extra-dig margin, pool only") in v.measurements
    assert ("Suggested pump flow", "6.4 m³/h", "the whole pool every 6 hours") in v.measurements
    assert ("Deck", "64.0 m²", "2 m wide")  # 12 × 8 − 32 in v.measurements
    assert v.missing == []


def test_quantities_per_material():
    look = Look.objects.filter(active=True).first()
    picks = ",".join(getattr(look, f).key for f in ("finish", "waterline", "coping", "decking", "glow"))
    v = builder_view(design(f"shape=rectangle&size=family&x=steps,deck,lights&m={picks}"))
    q = {layer: (name, qty) for layer, name, qty in v.quantities}
    assert q["Finish"] == (look.finish.name, "60.8 m²")
    assert q["Waterline"] == (look.waterline.name, "24.0 m")
    assert q["Coping"] == (look.coping.name, "24.0 m")
    assert q["Deck"] == (look.decking.name, "45.0 m²")
    assert q["Light colour"] == (look.glow.name, "3 lights")
    assert f"Finish, {look.finish.name}: 60.8 m²" in v.text
    assert v.text.startswith("A rectangle pool, about 8 × 4 m\n")


# ---------- Studio pages ----------

def lead_with_design(query="shape=l-shape&size=large&x=steps,deck&d=deep-1.2-2.4"):
    PoolDesign.objects.create(code="Ab3dEf6hJk9m", query=read(query).query)
    return a_lead(design_code="Ab3dEf6hJk9m")


def test_lead_page_shows_the_builder_view(client):
    signed_in(client, "owner")
    lead = lead_with_design()
    html = client.get(f"/studio/leads/{lead.pk}/").content.decode()
    for text in ["Their design", "Measurements, from the drawing", "Area to finish", "Copy spec as text", "Print job sheet",
                 'data-island="PoolViewer"', "Builder settings", "Your files on this lead"]:
        assert text in html
    sheet = client.get(f"/studio/leads/{lead.pk}/job-sheet/")
    assert sheet.status_code == 200 and 'name="spbk-print"' in sheet.content.decode()


def test_lead_without_a_design_has_no_panel(client):
    signed_in(client, "owner")
    lead = a_lead()
    assert "Their design" not in client.get(f"/studio/leads/{lead.pk}/").content.decode()
    assert client.get(f"/studio/leads/{lead.pk}/job-sheet/").status_code == 404


def test_builder_settings_owner_only_with_limits(client):
    signed_in(client, "editor")
    assert client.get("/studio/builder/").status_code == 403
    client.logout()
    signed_in(client, "owner", email="boss@example.com")
    assert client.post("/studio/builder/", {"extra_dig_margin": "5", "turnover_hours": "6", "deck_width": ""}).status_code == 200
    assert BuilderSettings.load().extra_dig_margin is None
    assert client.post("/studio/builder/", {"extra_dig_margin": "0.5", "turnover_hours": "6", "deck_width": ""}).status_code == 302
    assert float(BuilderSettings.load().extra_dig_margin) == 0.5


# ---------- Files ----------

def photo_with_gps() -> SimpleUploadedFile:
    img = Image.new("RGB", (3000, 2000), (120, 160, 90))
    exif = Image.Exif()
    exif[0x8825] = {2: (1.0, 17.0, 0.0)}  # a GPS block
    out = io.BytesIO()
    img.save(out, "JPEG", exif=exif)
    return SimpleUploadedFile("site.jpg", out.getvalue(), content_type="image/jpeg")


def test_upload_survey_and_photo_privately(client, settings):
    signed_in(client, "owner")
    lead = a_lead()
    pdf = SimpleUploadedFile("Plot survey.pdf", b"%PDF-1.7\n%test\n", content_type="application/pdf")
    assert client.post(f"/studio/leads/{lead.pk}/files/", {"file": pdf}).status_code == 302
    assert client.post(f"/studio/leads/{lead.pk}/files/", {"file": photo_with_gps()}).status_code == 302
    survey, photo = LeadFile.objects.order_by("pk")
    assert (survey.kind, survey.name, photo.kind) == ("survey", "Plot survey.pdf", "photo")
    # Outside MEDIA_ROOT, so the web server never serves them.
    assert Path(survey.file.path).is_relative_to(settings.PRIVATE_ROOT)
    assert not Path(survey.file.path).is_relative_to(settings.MEDIA_ROOT)
    with Image.open(photo.file.path) as img:
        assert img.format == "WEBP" and max(img.size) == 2400 and not img.getexif()
    r = client.get(f"/studio/leads/{lead.pk}/files/{survey.pk}/")
    assert r["Content-Type"] == "application/pdf" and "attachment" in r["Content-Disposition"]
    assert r["X-Content-Type-Options"] == "nosniff"


def test_wrong_file_type_refused(client):
    signed_in(client, "owner")
    lead = a_lead()
    bad = SimpleUploadedFile("survey.pdf", b"<script>alert(1)</script>", content_type="application/pdf")
    r = client.post(f"/studio/leads/{lead.pk}/files/", {"file": bad}, follow=True)
    assert not LeadFile.objects.exists()
    assert "A survey PDF, or a JPG, PNG or WebP photo." in r.content.decode()


def test_only_owners_open_or_add_files(client):
    owner_lead = a_lead()
    signed_in(client, "owner")
    client.post(f"/studio/leads/{owner_lead.pk}/files/", {"file": SimpleUploadedFile("s.pdf", b"%PDF-1.4 x")})
    f = LeadFile.objects.get()
    client.logout()
    signed_in(client, "editor", email="ed@example.com")
    assert client.get(f"/studio/leads/{owner_lead.pk}/files/{f.pk}/").status_code == 403
    assert client.post(f"/studio/leads/{owner_lead.pk}/files/", {"file": SimpleUploadedFile("t.pdf", b"%PDF-1.4 y")}).status_code == 403
    client.logout()
    assert client.get(f"/studio/leads/{owner_lead.pk}/files/{f.pk}/").status_code == 302  # to the login page


def test_remove_a_file(client):
    signed_in(client, "owner")
    lead = a_lead()
    client.post(f"/studio/leads/{lead.pk}/files/", {"file": SimpleUploadedFile("s.pdf", b"%PDF-1.4 x")})
    f = LeadFile.objects.get()
    path = Path(f.file.path)
    assert client.post(f"/studio/leads/{lead.pk}/files/{f.pk}/").status_code == 302
    assert not LeadFile.objects.exists() and not path.exists()
