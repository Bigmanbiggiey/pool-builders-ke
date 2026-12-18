"""Daily lead digest: what happened yesterday, what's still waiting, what's hidden on the site."""

from datetime import datetime, time, timedelta

from django.conf import settings
from django.contrib.auth.models import User
from django.core.mail import EmailMultiAlternatives
from django.db import IntegrityError, transaction
from django.db.models import Count
from django.template.loader import render_to_string
from django.utils import timezone

from leads.models import Lead

from .checklist import hidden_items
from .models import DigestLog


def recipients() -> list[str]:
    owners = User.objects.filter(is_active=True, groups__name="Owner").exclude(email="").values_list("email", flat=True)
    return sorted(set(owners) | set(settings.DIGEST_EXTRA_RECIPIENTS))


def build(day) -> dict:
    """`day` is the date the digest is sent; it reports the 24 h before 00:00 of that day."""
    tz = timezone.get_current_timezone()
    end = timezone.make_aware(datetime.combine(day, time.min), tz)
    start = end - timedelta(days=1)
    new = list(Lead.objects.filter(created_at__gte=start, created_at__lt=end).order_by("created_at"))
    labels = dict(Lead.SOURCES)
    by_source = [(labels.get(r["source"], r["source"]), r["n"]) for r in
                 Lead.objects.filter(created_at__gte=start, created_at__lt=end).values("source").annotate(n=Count("id")).order_by("-n")]
    waiting = Lead.objects.filter(status="new", created_at__lt=end - timedelta(days=2)).count()
    return {"day": day, "yesterday": start.date(), "leads": new, "by_source": by_source, "waiting": waiting,
            "hidden": hidden_items(), "studio_url": settings.SITE_URL + "/studio/leads/?status=new"}


def send_for(day, force: bool = False) -> str:
    """Send the digest for `day` once. Returns what happened, for logs and tests."""
    if DigestLog.objects.filter(day=day).exists() and not force:
        return "already-done"
    data = build(day)
    to = recipients()
    has_news = bool(data["leads"] or data["waiting"])
    try:
        with transaction.atomic():
            if force:
                DigestLog.objects.filter(day=day).delete()
            log = DigestLog.objects.create(day=day, lead_count=len(data["leads"]), skipped=not (has_news and to),
                                           recipients=", ".join(to))
    except IntegrityError:
        return "already-done"  # another process got there first
    if log.skipped:
        return "no-news" if not has_news else "no-recipients"
    n = len(data["leads"])
    subject = f"SPBK: {n} new lead{'s' if n != 1 else ''} yesterday" if n else f"SPBK: {data['waiting']} lead{'s' if data['waiting'] != 1 else ''} still waiting"
    text = render_to_string("studio/email/digest.txt", data)
    html = render_to_string("studio/email/digest.html", data)
    msg = EmailMultiAlternatives(subject, text, None, to)
    msg.attach_alternative(html, "text/html")
    msg.send()
    return "sent"
