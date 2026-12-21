"""Pitch demo (phase P): four clearly marked demo leads, each with a saved design, so Studio's builder
view has something to show on staging. Every lead is marked three ways: utm_source "demo", a note
that says so, and a design code starting "DemoPool". Run it again to refresh them; --delete removes
them (and only them). Refuses to run with DEBUG off unless --staging is given: never on production.

The designs are our pitch catalogue's looks and plain shapes: no prices, no claims about SPBK."""

from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from catalog.models import Look
from core.designer import SHAPES
from designs.models import PoolDesign
from designs.spec import read, spec_of
from leads.models import Lead

NOTE = "DEMO lead for the pitch, made by seed_demo_designs. Delete before launch (seed_demo_designs --delete)."
LAYERS = ("finish", "waterline", "coping", "decking", "glow")

# code, look, design query (without materials), site, status, hours ago
DEMOS = [
    ("DemoPool0001", "diani", "shape=rectangle&size=family&x=steps,lights,deck&d=same-1.2-1.2", "Karen, Nairobi", "new", 3),
    ("DemoPool0002", "mara", "shape=infinity&l=12&w=6&x=steps,lights,deck&d=slope-1-1.8&u=hotel", "Diani, Kwale", "contacted", 26),
    ("DemoPool0003", "lamu", "shape=custom&c=0,0;10,0;10,4.75r2;4.2,2.5;4.2,5;0,5;s5&x=steps,deck&d=deep-1.2-2.4"
                             "&g=20x18:6,9:45:1:h10,4.5;t17,15;g3,18", "Kiambu", "site_visit", 50),
    ("DemoPool0004", "naivasha", "shape=freeform&size=plunge&x=jacuzzi,lights,deck&d=same-1.4-1.4", "Naivasha", "new", 75),
]


class Command(BaseCommand):
    help = "Pitch demo: four marked demo leads with saved designs (staging only)."

    def add_arguments(self, parser):
        parser.add_argument("--staging", action="store_true", help="Confirm this is the staging site (needed with DEBUG off).")
        parser.add_argument("--delete", action="store_true", help="Remove the demo leads and designs, and nothing else.")

    def handle(self, *args, staging=False, delete=False, **opts):
        if not settings.DEBUG and not staging:
            raise CommandError("Refusing to run: DEBUG is off. On the staging site, add --staging. Never run it on production.")
        demo_leads = Lead.objects.filter(utm_source="demo", notes=NOTE)
        demo_designs = PoolDesign.objects.filter(code__startswith="DemoPool")
        if delete:
            n_leads, _ = demo_leads.delete()
            n_designs, _ = demo_designs.delete()
            self.stdout.write(f"Removed {n_leads} demo leads and {n_designs} demo designs.")
            return
        with transaction.atomic():
            demo_leads.delete()
            for code, look_key, query, site, status, hours in DEMOS:
                look = Look.objects.filter(key=look_key, active=True).first()
                picks = ",".join(getattr(look, layer).key for layer in LAYERS) if look else ""
                shared = read(query + (f"&m={picks}" if picks else ""))
                if shared is None:
                    raise CommandError(f"{code}: not a design ({query}).")
                PoolDesign.objects.update_or_create(code=code, defaults={"query": shared.query})
                link = f"{settings.SITE_URL}/d/{code}/"
                message = spec_of(shared).message(link).replace("Location: (not given yet)", f"Location: {site}")
                lead = Lead.objects.create(
                    source="designer", shape=SHAPES[shared.shape],
                    size=shared.about.removeprefix("about ") if shared.custom else f"{shared.size_label} ({shared.dims})",
                    extras=shared.extra_labels, county_text=site, page_url="/design/", message_text=message,
                    utm_source="demo", status=status, notes=NOTE, design_code=code,
                )
                Lead.objects.filter(pk=lead.pk).update(created_at=timezone.now() - timedelta(hours=hours))
        self.stdout.write(self.style.SUCCESS(f"Made {len(DEMOS)} demo leads with designs. Remove them with --delete."))
