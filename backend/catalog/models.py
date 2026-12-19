from django.db import models


class PoolType(models.Model):
    TINTS = [("aqua", "Aqua"), ("coral", "Coral"), ("sand", "Sand")]

    name = models.CharField(max_length=80)
    slug = models.SlugField(unique=True)
    blurb = models.CharField(max_length=200)
    body = models.TextField(blank=True, help_text="Longer text for the pool-type page.")
    typical_size = models.CharField(max_length=40, blank=True, help_text='e.g. "8 × 4 m"')
    price_from_kes = models.PositiveBigIntegerField(null=True, blank=True)
    price_on_request = models.BooleanField(default=False)
    build_time = models.CharField(max_length=40, blank=True, help_text='e.g. "about 8 weeks"')
    tint = models.CharField(max_length=10, choices=TINTS, default="aqua")
    order = models.PositiveSmallIntegerField(default=0)
    active = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["order", "name"]

    def __str__(self) -> str:
        return self.name

    @property
    def has_price(self) -> bool:
        return self.price_from_kes is not None or self.price_on_request


class BuildStage(models.Model):
    order = models.PositiveSmallIntegerField(unique=True)
    title = models.CharField(max_length=60)
    description = models.CharField(max_length=240)
    typical_duration = models.CharField(max_length=40, blank=True)

    class Meta:
        ordering = ["order"]

    def __str__(self) -> str:
        return f"{self.order}. {self.title}"
