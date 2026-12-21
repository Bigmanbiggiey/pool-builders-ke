from django.core.validators import RegexValidator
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

    @property
    def best_for(self) -> str:
        """Short "best for" line from catalog/guides.py, shown on a card that has no price yet."""
        from .guides import guide_for

        return (guide_for(self.slug) or {}).get("best_for", "")


class BuildStage(models.Model):
    order = models.PositiveSmallIntegerField(unique=True)
    title = models.CharField(max_length=60)
    description = models.CharField(max_length=240)
    typical_duration = models.CharField(max_length=40, blank=True)

    class Meta:
        ordering = ["order"]

    def __str__(self) -> str:
        return f"{self.order}. {self.title}"


# --- Material studio (PLAN-3D.md, phase J) ------------------------------------------------------

hex_colour = RegexValidator(r"^#[0-9A-Fa-f]{6}$", "Use a colour like #1FA7C9.")


class MaterialOption(models.Model):
    """One choice in the designer's material studio: a pool finish, waterline tile, coping, deck or
    light colour. The pitch catalogue is loaded by a migration; SPBK renames, reorders, hides or
    adds options in Studio. No prices here: the cost estimator is a later phase."""

    LAYERS = [
        ("finish", "Pool finish"),
        ("waterline", "Waterline tile"),
        ("coping", "Coping"),
        ("decking", "Deck"),
        ("glow", "Light colour"),
    ]
    # How the 3D view draws the surface until there is a real texture photo for it.
    PATTERNS = [
        ("plaster", "Plaster (fine grain)"),
        ("quartz", "Quartz (speckled)"),
        ("pebble", "Pebble"),
        ("mosaic", "Glass mosaic (small tiles)"),
        ("tile", "Large tiles"),
        ("stone", "Natural stone"),
        ("brick", "Paving blocks"),
        ("plank", "Planks"),
        ("grass", "Grass"),
        ("smooth", "Smooth"),
        ("light", "Light colour"),
        ("none", "None"),
    ]

    layer = models.CharField(max_length=10, choices=LAYERS)
    key = models.SlugField(max_length=40, help_text="Used in share links. Don't change it once shared.")
    name = models.CharField(max_length=60)
    line = models.CharField("One-line description", max_length=80, blank=True,
                            help_text="What it looks like, not a promise: e.g. “Pale stone, the coast classic.”")
    colour = models.CharField(max_length=7, validators=[hex_colour], help_text="Main colour, for the swatch and the plan.")
    water = models.CharField("Water colour", max_length=7, blank=True, validators=[hex_colour],
                             help_text="Pool finishes only: the colour the water takes over this finish.")
    pattern = models.CharField(max_length=10, choices=PATTERNS, default="smooth")
    order = models.PositiveSmallIntegerField(default=0)
    active = models.BooleanField("Shown in the designer", default=True)

    class Meta:
        ordering = ["layer", "order", "name"]
        constraints = [models.UniqueConstraint(fields=["layer", "key"], name="material_layer_key")]

    def __str__(self) -> str:
        return f"{self.get_layer_display()}: {self.name}"

    def as_prop(self) -> dict:
        return {"key": self.key, "name": self.name, "line": self.line, "colour": self.colour,
                "water": self.water, "pattern": self.pattern}


class Look(models.Model):
    """A finished look: one option from every layer, applied with one tap."""

    key = models.SlugField(max_length=40, unique=True)
    name = models.CharField(max_length=40)
    line = models.CharField("One-line description", max_length=80, blank=True)
    finish = models.ForeignKey(MaterialOption, on_delete=models.PROTECT, related_name="+", limit_choices_to={"layer": "finish"})
    waterline = models.ForeignKey(MaterialOption, on_delete=models.PROTECT, related_name="+", limit_choices_to={"layer": "waterline"})
    coping = models.ForeignKey(MaterialOption, on_delete=models.PROTECT, related_name="+", limit_choices_to={"layer": "coping"})
    decking = models.ForeignKey(MaterialOption, on_delete=models.PROTECT, related_name="+", limit_choices_to={"layer": "decking"},
                                verbose_name="deck")
    glow = models.ForeignKey(MaterialOption, on_delete=models.PROTECT, related_name="+", limit_choices_to={"layer": "glow"},
                             verbose_name="light colour")
    dusk = models.BooleanField("Show at night", default=False, help_text="Open this look with the pool lights on, at night.")
    order = models.PositiveSmallIntegerField(default=0)
    active = models.BooleanField("Shown in the designer", default=True)

    class Meta:
        ordering = ["order", "name"]

    def __str__(self) -> str:
        return self.name

    def parts(self) -> list[MaterialOption]:
        return [self.finish, self.waterline, self.coping, self.decking, self.glow]
