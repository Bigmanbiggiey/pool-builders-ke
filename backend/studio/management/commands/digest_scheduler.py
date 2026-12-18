import time

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import close_old_connections
from django.utils import timezone

from studio.digest import send_for


class Command(BaseCommand):
    help = "Long-running loop for the scheduler container: sends the digest at DIGEST_HOUR Nairobi time."

    def handle(self, *args, **opts):
        self.stdout.write(f"Digest scheduler running; sends at {settings.DIGEST_HOUR:02d}:00 {settings.TIME_ZONE}.")
        while True:
            now = timezone.localtime()
            if now.hour >= settings.DIGEST_HOUR:
                close_old_connections()
                result = send_for(now.date())
                if result != "already-done":
                    self.stdout.write(f"{now:%Y-%m-%d %H:%M} lead digest: {result}")
            time.sleep(300)
