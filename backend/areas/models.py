from django.db import models
from django.urls import reverse


class County(models.Model):
    REGIONS = [
        ("nairobi", "Nairobi"),
        ("central", "Central"),
        ("coast", "Coast"),
        ("eastern", "Eastern"),
        ("north_eastern", "North Eastern"),
        ("nyanza", "Nyanza"),
        ("rift_valley", "Rift Valley"),
        ("western", "Western"),
    ]

    code = models.PositiveSmallIntegerField(unique=True, help_text="Official county code 1–47.")
    name = models.CharField(max_length=60)
    slug = models.SlugField(unique=True)
    region = models.CharField(max_length=20, choices=REGIONS)
    towns = models.CharField(max_length=160, blank=True, help_text="Shown on chips, e.g. 'Diani'.")
    intro = models.TextField(blank=True)
    featured = models.BooleanField(default=False, help_text="Show on the home page list.")
    published = models.BooleanField(
        default=False, help_text="Give the county its own page. Only publish once it has content."
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "counties"

    def __str__(self) -> str:
        return self.name

    def get_absolute_url(self) -> str:
        return reverse("areas:county", args=[self.slug])

    @property
    def chip_label(self) -> str:
        return self.towns or self.name
