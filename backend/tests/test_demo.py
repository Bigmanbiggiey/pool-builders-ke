"""seed_demo_designs (phase P): staging only, clearly marked, refreshable, removable."""

import pytest
from django.core.management import CommandError, call_command

from designs.models import PoolDesign
from leads.models import Lead

pytestmark = pytest.mark.django_db


def test_refuses_without_debug_or_staging_flag(settings):
    settings.DEBUG = False
    with pytest.raises(CommandError, match="DEBUG is off"):
        call_command("seed_demo_designs")
    assert not Lead.objects.exists()


def test_makes_marked_demo_leads_with_designs(settings, client):
    settings.DEBUG = False
    real = Lead.objects.create(source="cta", message_text="A real lead")
    call_command("seed_demo_designs", "--staging")
    call_command("seed_demo_designs", "--staging")  # again: refreshed, not doubled
    demos = Lead.objects.exclude(pk=real.pk)
    assert demos.count() == 4 and PoolDesign.objects.count() == 4
    assert all(d.utm_source == "demo" and d.notes.startswith("DEMO") and d.design for d in demos)
    custom = demos.get(design_code="DemoPool0003")
    assert (custom.shape, custom.size) == ("Custom shape", "41 m², fits in 10 × 5 m")
    assert "Location: Kiambu\nMy design: http" in custom.message_text and "Garden sketch:" in custom.message_text
    assert "Look: Lamu" in custom.message_text
    assert client.get("/d/DemoPool0002/").status_code == 200
    call_command("seed_demo_designs", "--staging", "--delete")
    assert list(Lead.objects.all()) == [real] and not PoolDesign.objects.exists()
