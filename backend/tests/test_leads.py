import pytest
from django.urls import reverse

from leads.models import Lead

pytestmark = pytest.mark.django_db
URL = "/api/leads/"


def test_designer_lead_is_stored(client):
    payload = {
        "source": "designer", "shape": "L-shape", "size": "Large (10 × 5 m)", "extras": ["Jacuzzi", "Deck"],
        "county_text": "Diani", "page_url": "/", "message_text": "Hi SPBK!", "utm_source": "tiktok",
    }
    r = client.post(URL, payload, content_type="application/json")
    assert r.status_code == 201
    lead = Lead.objects.get()
    assert (lead.source, lead.shape, lead.extras, lead.county_text, lead.status) == (
        "designer", "L-shape", ["Jacuzzi", "Deck"], "Diani", "new",
    )


def test_url_name_matches_frontend_constant():
    assert reverse("leads:create") == URL


def test_honeypot_stores_nothing(client):
    r = client.post(URL, {"source": "cta", "website": "spam.example"}, content_type="application/json")
    assert r.status_code == 204
    assert Lead.objects.count() == 0


@pytest.mark.parametrize("payload", [{"source": "nope"}, {}, {"source": "cta", "extras": ["x"] * 11}])
def test_rejects_bad_input(client, payload):
    assert client.post(URL, payload, content_type="application/json").status_code == 400


def test_only_post(client):
    assert client.get(URL).status_code == 405


def test_rate_limited_per_visitor(client):
    for _ in range(20):
        assert client.post(URL, {"source": "cta"}, content_type="application/json").status_code == 201
    assert client.post(URL, {"source": "cta"}, content_type="application/json").status_code == 429
