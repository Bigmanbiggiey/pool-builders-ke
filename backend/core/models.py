from django.core.cache import cache
from django.db import models


class SiteSettings(models.Model):
    """One row of business facts. Empty optional fields hide their block on the site."""

    business_name = models.CharField(max_length=120, default="Swimming Pool Builders Kenya Ltd")
    short_name = models.CharField(max_length=20, default="SPBK")
    tagline = models.CharField(max_length=120, default="Luxury Crafted. Dreams Delivered.")
    phone_display = models.CharField(max_length=30, default="0714 855 296")
    whatsapp_number = models.CharField(
        max_length=20, default="254714855296", help_text="International format, digits only."
    )
    email = models.EmailField(blank=True)
    address = models.CharField(max_length=200, blank=True)
    hours = models.CharField(max_length=120, blank=True)
    coverage = models.CharField(max_length=120, default="All 47 counties in Kenya")
    nca_reg_no = models.CharField("NCA registration no.", max_length=60, blank=True)
    google_rating = models.DecimalField(max_digits=2, decimal_places=1, null=True, blank=True)
    google_review_count = models.PositiveIntegerField(null=True, blank=True)
    google_profile_url = models.URLField(blank=True)
    warranty_years = models.PositiveSmallIntegerField(null=True, blank=True)
    warranty_note = models.CharField(max_length=160, blank=True)
    site_visit_is_free = models.BooleanField(
        null=True, blank=True, help_text="Leave empty until SPBK confirms."
    )
    tiktok_url = models.URLField(default="https://www.tiktok.com/@poolbuilderske")
    x_url = models.URLField(default="https://x.com/PoolbuildersKe")
    tiktok_likes_display = models.CharField(
        max_length=20, blank=True, default="42K+", help_text="Shown in the hero. Empty hides it."
    )

    class Meta:
        verbose_name = "site settings"
        verbose_name_plural = "site settings"

    def __str__(self) -> str:
        return "Site settings"

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)
        cache.delete("site_settings")

    @classmethod
    def load(cls) -> "SiteSettings":
        obj = cache.get("site_settings")
        if obj is None:
            obj, _ = cls.objects.get_or_create(pk=1)
            cache.set("site_settings", obj, 300)
        return obj

    @property
    def has_trust_facts(self) -> bool:
        return bool(self.nca_reg_no or self.google_rating or self.warranty_years)
