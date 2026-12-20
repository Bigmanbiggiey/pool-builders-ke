"""Phase F (PLAN-IMPROVEMENTS.md #31, 32, 34–36): CSP, report endpoint, headers, lead origins, HEIC."""

import json
import logging
import re
from datetime import timedelta
from io import BytesIO
from pathlib import Path

import pytest
from django.conf import settings as django_settings
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone

from leads.models import Lead
from spbk.csp_policy import build_policy
from studio.images import HEIF_MESSAGE, process_upload
from studio.views import bar_rows, origin_counts

from .test_studio import a_lead, signed_in

pytestmark = pytest.mark.django_db
ROOT = Path(__file__).resolve().parents[2]


# --- #34 Content-Security-Policy ----------------------------------------------------------------

def test_production_policy_is_strict():
    p = build_policy(plausible_script="https://plausible.io/js/script.tagged-events.js")
    assert p["script-src"][-1] == "https://plausible.io" and "'unsafe-inline'" not in p["script-src"]
    assert p["style-src"] == ["'self'"]
    assert p["connect-src"] == ["'self'", "https://plausible.io"]
    assert p["frame-ancestors"] == ["'none'"] and p["object-src"] == ["'none'"] and p["base-uri"] == ["'none'"]
    assert p["img-src"] == ["'self'", "data:"]
    assert build_policy(media_host="https://media.example.com/photos/")["img-src"][-1] == "https://media.example.com"


def test_dev_policy_allows_vite_only_in_dev():
    p = build_policy(vite_dev_origin="http://localhost:5173")
    assert "http://localhost:5173" in p["script-src"] and "'unsafe-inline'" in p["style-src"]
    assert "ws://localhost:5173" in p["connect-src"]
    assert not any("localhost" in v for vals in build_policy().values() if isinstance(vals, list) for v in vals)


def test_report_only_header_with_a_nonce_on_both_inline_scripts(client, settings):
    settings.PLAUSIBLE_DOMAIN = "poolbuilders.co.ke"
    settings.SECURE_CSP_REPORT_ONLY = build_policy(plausible_script=settings.PLAUSIBLE_SCRIPT)
    response = client.get("/")
    assert "Content-Security-Policy" not in response.headers  # not enforced yet
    header = response.headers["Content-Security-Policy-Report-Only"]
    nonce = re.search(r"'nonce-([^']+)'", header).group(1)
    html = response.content.decode()
    # Our two inline scripts (the "js"/"lite" flag and the Plausible stub). The tests run Vite in dev
    # mode, whose inline preamble the dev policy allows; production has no other inline script.
    for marker in ('d.classList.add("js")', "window.plausible = window.plausible"):
        tag = re.search(r"<script([^>]*)>[^<]*" + re.escape(marker), html).group(1)
        assert tag == f' nonce="{nonce}"', marker
    assert "report-uri /csp-report/" in header and "frame-ancestors 'none'" in header
    assert client.get("/").headers["Content-Security-Policy-Report-Only"] != header  # fresh nonce each request


def test_csp_enforce_switch_is_off_by_default():
    assert not getattr(django_settings, "SECURE_CSP", None)
    assert django_settings.SECURE_CSP_REPORT_ONLY["report-uri"] == "/csp-report/"


def test_studio_pages_have_no_inline_styles(client):
    signed_in(client, "owner")
    a_lead(utm_source="tiktok")
    for path in ("/studio/", "/studio/more/", "/studio/leads/", "/studio/projects/"):
        assert 'style="' not in client.get(path).content.decode(), path


# --- CSP report endpoint --------------------------------------------------------------------------

def report(**fields) -> str:
    return json.dumps({"csp-report": {"document-uri": "https://poolbuilders.co.ke/design/?shape=oval&l=9",
                                      "blocked-uri": "https://evil.example/x.js?token=1",
                                      "effective-directive": "script-src-elem", **fields}})


def test_csp_report_logs_one_line_without_query_strings(client, caplog):
    with caplog.at_level(logging.WARNING, logger="spbk.csp"):
        response = client.post("/csp-report/", report(), content_type="application/csp-report")
    assert response.status_code == 204
    [line] = [r.getMessage() for r in caplog.records if r.name == "spbk.csp"]
    assert line == "CSP violation: script-src-elem blocked https://evil.example/x.js on https://poolbuilders.co.ke/design/"


def test_csp_report_ignores_junk_and_is_capped(client, caplog):
    with caplog.at_level(logging.WARNING, logger="spbk.csp"):
        assert client.post("/csp-report/", "not json", content_type="application/csp-report").status_code == 204
        assert client.post("/csp-report/", "x" * 9000, content_type="application/csp-report").status_code == 204
        for _ in range(25):
            client.post("/csp-report/", report(), content_type="application/csp-report")
    assert len([r for r in caplog.records if r.name == "spbk.csp"]) == 18  # 20 per minute, 2 spent on junk
    assert client.get("/csp-report/").status_code == 405


# --- #35, #36 headers in Caddy, HSTS in one place -------------------------------------------------

def test_caddy_sends_frame_and_hsts_headers_for_every_response():
    caddy = (ROOT / "deploy" / "Caddyfile").read_text(encoding="utf-8")
    block = re.search(r"\theader \{(.*?)\n\t\}", caddy, flags=re.S).group(1)
    assert "defer" in block and "X-Frame-Options DENY" in block and 'Strict-Transport-Security "max-age=31536000"' in block
    assert caddy.index("handle_path /media/*") < caddy.index("\theader {")  # same site block as /media/


def test_django_never_sends_hsts(client):
    assert django_settings.SECURE_HSTS_SECONDS == 0
    assert "Strict-Transport-Security" not in client.get("/").headers


# --- #32 where leads came from --------------------------------------------------------------------

def test_origin_counts_group_and_order():
    rows = [{"utm_source": "tiktok", "n": 3}, {"utm_source": "TikTok ", "n": 1}, {"utm_source": "twitter", "n": 1},
            {"utm_source": "x", "n": 1}, {"utm_source": "", "n": 2}, {"utm_source": "facebook", "n": 1}]
    assert origin_counts(rows) == [("TikTok", 4), ("X", 2), ("Direct", 2), ("Other", 1)]
    assert origin_counts([]) == []
    assert [r["pct"] for r in bar_rows([("A", 50), ("B", 1)])] == [100, 4]


def test_owner_home_shows_where_leads_came_from(client):
    signed_in(client, "owner")
    a_lead(utm_source="tiktok")
    a_lead(utm_source="tiktok")
    a_lead()
    old = a_lead(utm_source="x")
    Lead.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=8))
    html = client.get("/studio/").content.decode()
    assert "WHERE THEY CAME FROM" in html
    assert "<title>TikTok: 2</title>" in html and "<title>Direct: 1</title>" in html
    assert "<title>X:" not in html  # older than a week


def test_editor_home_has_no_lead_charts(client):
    signed_in(client, "editor")
    a_lead(utm_source="tiktok")
    assert "WHERE THEY CAME FROM" not in client.get("/studio/").content.decode()


# --- #31 HEIC photos ------------------------------------------------------------------------------

@pytest.mark.parametrize("brand", [b"heic", b"mif1", b"heix"])
def test_heic_upload_gets_a_clear_message(brand):
    data = b"\x00\x00\x00\x18ftyp" + brand + b"\x00" * 64
    upload = SimpleUploadedFile("IMG_0001.HEIC", data, content_type="image/heic")
    with pytest.raises(ValidationError) as exc:
        process_upload(upload)
    assert exc.value.messages == [HEIF_MESSAGE]


def test_jpeg_named_heic_is_still_read(settings, tmp_path):
    """Detection reads the file's bytes, not its name."""
    from PIL import Image

    settings.MEDIA_ROOT = tmp_path
    buf = BytesIO()
    Image.new("RGB", (40, 30), (41, 182, 216)).save(buf, "JPEG")
    info = process_upload(SimpleUploadedFile("photo.heic", buf.getvalue(), content_type="image/heic"))
    assert info["width"] == 40
