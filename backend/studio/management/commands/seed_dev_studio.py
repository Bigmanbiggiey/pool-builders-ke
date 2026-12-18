"""Local development only: test accounts (Owner, Editor) with 2-step set up, plus sample leads.

Writes the generated password and 2-step keys to backend/dev-credentials.txt (git-ignored).
Refuses to run unless DEBUG is on."""

import secrets
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone
from django_otp.plugins.otp_totp.models import TOTPDevice

from leads.models import Lead
from studio.roles import set_role

SAMPLE_LEADS = [
    dict(source="designer", shape="L-shape", size="Large (10 × 5 m)", extras=["Jacuzzi", "Deck"], county_text="Diani",
         message_text="Hi SPBK! I designed a pool on your website.\nShape: L-shape\nSize: Large, about 10 × 5 m\nExtras: Jacuzzi, Deck\nLocation: Diani\nPlease send me a free quote.", hours=2),
    dict(source="price_row", pool_type="Infinity pool", county_text="", message_text="Hi SPBK! I would like to know more about: Infinity pool", hours=5),
    dict(source="project", pool_type="Family pool", message_text="Hi SPBK! I saw [Sample project] on your website and I want a pool like it.", hours=30),
    dict(source="designer", shape="Rectangle", size="Family (8 × 4 m)", extras=["Steps"], county_text="Machakos", status="contacted",
         message_text="Hi SPBK! I designed a pool on your website.\nShape: Rectangle\nSize: Family, about 8 × 4 m\nExtras: Steps\nLocation: Machakos\nPlease send me a free quote.", hours=60),
    dict(source="sticky", message_text="Hi SPBK! I would like a free quote for a swimming pool.", status="site_visit", hours=90, utm_source="tiktok"),
]


class Command(BaseCommand):
    help = "DEV ONLY: create Studio test accounts and sample leads."

    def handle(self, *args, **opts):
        if not settings.DEBUG:
            raise CommandError("Refusing to run: DEBUG is off. This command is for local development only.")
        password = secrets.token_urlsafe(12)
        lines = ["SPBK Studio local test accounts (DEV ONLY, do not reuse)", f"password (all): {password}", ""]
        for role, email in [("owner", "owner@spbk.test"), ("editor", "editor@spbk.test")]:
            user, _ = User.objects.get_or_create(username=email, defaults={"email": email, "first_name": role.title()})
            user.set_password(password)
            user.is_active = True
            user.save()
            set_role(user, role)
            TOTPDevice.objects.filter(user=user).delete()
            device = TOTPDevice.objects.create(user=user, name="dev", confirmed=True)
            lines.append(f"{role}: {email}  totp_key_hex={device.key}")
        if not Lead.objects.exists():
            now = timezone.now()
            for spec in SAMPLE_LEADS:
                spec = dict(spec)
                hours = spec.pop("hours")
                lead = Lead.objects.create(page_url="/", **spec)
                Lead.objects.filter(pk=lead.pk).update(created_at=now - timedelta(hours=hours))
        out = Path(settings.BASE_DIR) / "dev-credentials.txt"
        out.write_text("\n".join(lines) + "\n", encoding="utf-8")
        self.stdout.write(f"Test accounts ready. Details written to {out.name} (git-ignored).")
