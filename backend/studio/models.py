import secrets
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone


class ChangeLog(models.Model):
    """Who changed what in the Studio. Shown as "Recent changes" on Home."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    summary = models.CharField(max_length=200)
    url = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return self.summary


def _token() -> str:
    return secrets.token_urlsafe(32)


class Invite(models.Model):
    """Owner invites an Editor. The link works once and expires after 48 hours."""

    ROLES = [("editor", "Editor"), ("owner", "Owner")]

    email = models.EmailField()
    role = models.CharField(max_length=10, choices=ROLES, default="editor")
    token = models.CharField(max_length=64, unique=True, default=_token)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def expires_at(self):
        return self.created_at + timedelta(hours=48)

    @property
    def is_usable(self) -> bool:
        return self.used_at is None and timezone.now() < self.expires_at


class DigestLog(models.Model):
    """One row per digest day, so the morning email is never sent twice."""

    day = models.DateField(unique=True)
    sent_at = models.DateTimeField(auto_now_add=True)
    recipients = models.TextField(blank=True)
    lead_count = models.PositiveIntegerField(default=0)
    skipped = models.BooleanField(default=False, help_text="Nothing new, so nothing was sent.")


class BuilderSettings(models.Model):
    """The Owner's own figures for the builder view (one row). Empty until set: the measurements that
    need them (digging volume, pump flow) stay hidden rather than use a number nobody gave us. Never
    shown to customers."""

    extra_dig_margin = models.DecimalField(
        "Extra-dig margin (m)", max_digits=3, decimal_places=2, null=True, blank=True,
        help_text="How much wider and deeper than the finished pool you dig, all round. For the digging volume.")
    turnover_hours = models.DecimalField(
        "Turnover (hours)", max_digits=4, decimal_places=1, null=True, blank=True,
        help_text="How many hours the pump takes to move the whole pool once. For the suggested pump flow.")
    deck_width = models.DecimalField(
        "Deck width (m)", max_digits=3, decimal_places=2, null=True, blank=True,
        help_text="Your usual deck width round the pool. Without it, the deck area uses the 1.5 m drawn in 3D.")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = "builder settings"

    @classmethod
    def load(cls) -> "BuilderSettings":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def as_numbers(self) -> dict:
        f = lambda v: float(v) if v is not None else None  # noqa: E731
        return {"margin": f(self.extra_dig_margin), "turnover": f(self.turnover_hours), "deck_width": f(self.deck_width)}
