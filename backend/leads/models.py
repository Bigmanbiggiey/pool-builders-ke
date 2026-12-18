from django.db import models


class Lead(models.Model):
    """A visitor's intent to contact SPBK on WhatsApp. Holds no name or phone number."""

    SOURCES = [
        ("designer", "Pool designer"),
        ("price_row", "Price guide"),
        ("project", "Project card"),
        ("garden_photo", "Garden photo"),
        ("cta", "General WhatsApp button"),
        ("sticky", "Mobile sticky bar"),
        ("area_page", "Area page"),
    ]
    STATUSES = [
        ("new", "New"),
        ("contacted", "Contacted"),
        ("site_visit", "Site visit booked"),
        ("quoted", "Quoted"),
        ("won", "Won"),
        ("lost", "Lost"),
    ]

    source = models.CharField(max_length=20, choices=SOURCES)
    pool_type = models.CharField(max_length=80, blank=True)
    shape = models.CharField(max_length=40, blank=True)
    size = models.CharField(max_length=40, blank=True)
    extras = models.JSONField(default=list, blank=True)
    county_text = models.CharField(max_length=80, blank=True)
    page_url = models.CharField(max_length=300, blank=True)
    message_text = models.TextField(blank=True)
    utm_source = models.CharField(max_length=80, blank=True)
    utm_medium = models.CharField(max_length=80, blank=True)
    utm_campaign = models.CharField(max_length=80, blank=True)
    status = models.CharField(max_length=12, choices=STATUSES, default="new")
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.get_source_display()} · {self.created_at:%d %b %Y %H:%M}"
