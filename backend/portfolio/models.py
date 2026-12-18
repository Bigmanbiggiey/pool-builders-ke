from django.db import models
from django.urls import reverse

from areas.models import County
from catalog.models import PoolType


class PublishedQuerySet(models.QuerySet):
    def published(self):
        return self.filter(published=True)


class Project(models.Model):
    title = models.CharField(max_length=120)
    slug = models.SlugField(unique=True)
    county = models.ForeignKey(County, on_delete=models.PROTECT, related_name="projects")
    pool_type = models.ForeignKey(PoolType, on_delete=models.PROTECT, related_name="projects")
    length_m = models.DecimalField(max_digits=5, decimal_places=1, null=True, blank=True)
    width_m = models.DecimalField(max_digits=5, decimal_places=1, null=True, blank=True)
    weeks_on_site = models.PositiveSmallIntegerField(null=True, blank=True)
    story = models.TextField(blank=True)
    completed_on = models.DateField(null=True, blank=True)
    tiktok_url = models.URLField(blank=True)
    cover = models.ImageField(upload_to="projects/", blank=True)
    cover_alt = models.CharField(max_length=160, blank=True)
    featured = models.BooleanField(default=False)
    published = models.BooleanField(default=False)
    draft_step = models.PositiveSmallIntegerField(default=1, help_text="Studio wizard step to resume at.")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = PublishedQuerySet.as_manager()

    class Meta:
        ordering = ["-featured", "-completed_on", "-created_at"]

    def __str__(self) -> str:
        return self.title

    def get_absolute_url(self) -> str:
        return reverse("portfolio:detail", args=[self.slug])

    @property
    def size_label(self) -> str:
        if self.length_m and self.width_m:
            return f"{self.length_m.normalize():f} × {self.width_m.normalize():f} m"
        return ""

    @property
    def before_image(self):
        return self.images.filter(is_before=True).first()

    @property
    def after_image(self):
        return self.images.filter(is_after=True).first()


class ProjectImage(models.Model):
    STAGES = [
        ("site", "Site / design"),
        ("excavation", "Excavation"),
        ("base", "Hardcore & base"),
        ("steel", "Steel reinforcement"),
        ("shell", "Concrete shell"),
        ("plumbing", "Plumbing & filtration"),
        ("finish", "Plaster & tiles"),
        ("fill", "Fill & handover"),
        ("finished", "Finished"),
    ]

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to="projects/stages/")
    alt = models.CharField(max_length=160)
    stage = models.CharField(max_length=20, choices=STAGES)
    is_before = models.BooleanField(default=False, help_text="Shell photo for before/after.")
    is_after = models.BooleanField(default=False, help_text="Finished photo for before/after.")
    order = models.PositiveSmallIntegerField(default=0)
    width = models.PositiveIntegerField(null=True, blank=True)
    height = models.PositiveIntegerField(null=True, blank=True)
    variants = models.JSONField(default=dict, blank=True, help_text="Smaller WebP copies by width, for srcset.")

    class Meta:
        ordering = ["order", "id"]

    def __str__(self) -> str:
        return f"{self.project} · {self.get_stage_display()}"

    @property
    def srcset(self) -> str:
        from django.core.files.storage import default_storage

        return ", ".join(f"{default_storage.url(path)} {w}w" for w, path in sorted(self.variants.items(), key=lambda kv: int(kv[0])))


class Testimonial(models.Model):
    name = models.CharField(max_length=80)
    county = models.ForeignKey(County, on_delete=models.SET_NULL, null=True, blank=True)
    pool_type = models.ForeignKey(PoolType, on_delete=models.SET_NULL, null=True, blank=True)
    quote = models.TextField()
    video_url = models.URLField(blank=True)
    consent_given = models.BooleanField(default=False, help_text="Required before it can show.")
    published = models.BooleanField(default=False)

    objects = PublishedQuerySet.as_manager()

    def __str__(self) -> str:
        return f"{self.name}: {self.quote[:40]}"


class NamedClient(models.Model):
    name = models.CharField(max_length=120)
    logo = models.ImageField(upload_to="clients/", blank=True)
    permission_given = models.BooleanField(default=False)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["order", "name"]

    def __str__(self) -> str:
        return self.name
