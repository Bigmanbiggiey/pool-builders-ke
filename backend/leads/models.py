from django.db import models

from core.private_storage import get_private_storage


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
    updated_at = models.DateTimeField(auto_now=True)
    contacted_at = models.DateTimeField(null=True, blank=True)
    updated_by = models.ForeignKey("auth.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    # The saved design the message links to (/d/<code>/). A code, not a key: the lead and the design
    # are sent side by side from the visitor's browser and can arrive in either order.
    design_code = models.CharField(max_length=12, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.get_source_display()} · {self.created_at:%d %b %Y %H:%M}"

    @property
    def design(self):
        from designs.models import PoolDesign

        return PoolDesign.objects.filter(code=self.design_code).first() if self.design_code else None

    @property
    def headline(self) -> str:
        """Short summary for lists, e.g. "L-shape · Large (10 × 5 m) · Jacuzzi, Deck"."""
        if self.source == "designer":
            parts = [p for p in [self.shape, self.size, ", ".join(self.extras or [])] if p]
            return " · ".join(parts) or "Pool designer"
        if self.pool_type:
            return self.pool_type
        first = (self.message_text or "").splitlines()
        return first[0][:80] if first else self.get_source_display()


class LeadFile(models.Model):
    """The builder's own file on a lead: a survey PDF or a site photo. Private: Owners only."""

    KINDS = [("survey", "Survey PDF"), ("photo", "Site photo")]

    lead = models.ForeignKey(Lead, on_delete=models.CASCADE, related_name="files")
    kind = models.CharField(max_length=10, choices=KINDS)
    file = models.FileField(upload_to="leads/%Y/%m/", storage=get_private_storage)
    name = models.CharField(max_length=120, help_text="The file's name as uploaded.")
    size = models.PositiveIntegerField(default=0)
    uploaded_by = models.ForeignKey("auth.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self) -> str:
        return self.name
