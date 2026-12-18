from django.core.management.base import BaseCommand
from django.utils import timezone

from studio.digest import send_for


class Command(BaseCommand):
    help = "Send today's lead digest email (once per day, only if there is news)."

    def add_arguments(self, parser):
        parser.add_argument("--force", action="store_true", help="Send again even if today's digest was already handled.")

    def handle(self, *args, force=False, **opts):
        result = send_for(timezone.localdate(), force=force)
        self.stdout.write(f"Lead digest: {result}")
