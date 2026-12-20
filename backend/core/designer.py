"""Reads a shared pool-designer link (/design/?shape=l-shape&size=family&x=steps,deck, or l=9.5&w=4
for a custom size, and m=finish,waterline,coping,deck,light for the material studio's picks), so the
share preview and the no-JS fallback show the same design the island draws.

Mirrors frontend/src/lib/designer.ts (option ids, limits, wording): keep the two in step.
"""

import re
from dataclasses import dataclass
from math import floor, isfinite

SHAPES = {"rectangle": "Rectangle", "l-shape": "L-shape", "freeform": "Freeform", "infinity": "Infinity edge"}
SHAPE_PHRASE = {"rectangle": "A rectangle", "l-shape": "An L-shape", "freeform": "A freeform", "infinity": "An infinity-edge"}
SIZES = {"plunge": ("Plunge", 4.0, 3.0), "family": ("Family", 8.0, 4.0), "large": ("Large", 10.0, 5.0)}
EXTRAS = {"jacuzzi": "Jacuzzi", "steps": "Steps", "lights": "Lights", "deck": "Deck"}
LEN_MIN, LEN_MAX, WID_MIN, WID_MAX, STEP = 2.0, 25.0, 2.0, 12.0, 0.5
KEYS = ("shape", "size", "x", "l", "w", "m")
MATERIAL_LAYERS = ("finish", "waterline", "coping", "decking", "glow")
_KEY = re.compile(r"^[a-z0-9-]{1,40}$")

DEFAULT_SHAPE, DEFAULT_LEN, DEFAULT_WID, DEFAULT_EXTRAS = "rectangle", 8.0, 4.0, ("steps", "deck")


def _num(v: float) -> str:
    return f"{v:g}"


def _fit(length: float, width: float) -> tuple[float, float]:
    """0.5 m grid, inside the limits, width never past length (as fitDims in designer.ts)."""
    def half(n: float) -> float:
        return floor(n / STEP + 0.5) * STEP  # Math.round, not banker's rounding

    l = min(LEN_MAX, max(LEN_MIN, half(length)))
    w = min(min(WID_MAX, l), max(WID_MIN, half(width)))
    return l, w


@dataclass(frozen=True)
class SharedDesign:
    shape: str
    length: float
    width: float
    extras: tuple[str, ...]
    # One option key per layer (MATERIAL_LAYERS order), or None when nothing was picked.
    # Only the shape is checked here; the view keeps keys that exist in the catalogue.
    materials: tuple[str, ...] | None = None

    @property
    def preset(self) -> str | None:
        return next((k for k, (_, l, w) in SIZES.items() if (l, w) == (self.length, self.width)), None)

    @property
    def size_label(self) -> str:
        return SIZES[self.preset][0] if self.preset else "Custom"

    @property
    def dims(self) -> str:
        return f"{_num(self.length)} × {_num(self.width)} m"

    @property
    def title(self) -> str:
        """"An L-shape pool, about 8 × 4 m" (share previews)."""
        return f"{SHAPE_PHRASE[self.shape]} pool, about {self.dims}"

    @property
    def extra_labels(self) -> list[str]:
        return [EXTRAS[e] for e in self.extras]

    @property
    def query(self) -> str:
        size = f"size={self.preset}" if self.preset else f"l={_num(self.length)}&w={_num(self.width)}"
        picks = f"&m={','.join(self.materials)}" if self.materials else ""
        return f"shape={self.shape}&{size}&x={','.join(self.extras)}{picks}"

    @property
    def message(self) -> str:
        """The WhatsApp text, as designerMessage() writes it (no location yet)."""
        extras = ", ".join(self.extra_labels) or "none"
        return "\n".join([
            "Hi SPBK! I designed a pool on your website.",
            f"Shape: {SHAPES[self.shape]}",
            f"Size: {self.size_label}, about {self.dims}",
            f"Extras: {extras}",
            "Location: (not given yet)",
            "Please send me a free quote.",
        ])


def parse_design(params) -> SharedDesign | None:
    """None for a plain visit; unknown values fall back to the defaults."""
    if not any(k in params for k in KEYS):
        return None
    shape = params.get("shape", "")
    shape = shape if shape in SHAPES else DEFAULT_SHAPE
    size = params.get("size", "")
    length, width = (SIZES[size][1], SIZES[size][2]) if size in SIZES else (DEFAULT_LEN, DEFAULT_WID)
    try:
        l, w = float(params.get("l", "")), float(params.get("w", ""))
        if isfinite(l) and isfinite(w) and l > 0 and w > 0:
            length, width = _fit(l, w)
    except ValueError:
        pass
    if "x" in params:
        picked = set(params.get("x", "").split(","))
        extras = tuple(e for e in EXTRAS if e in picked)
    else:
        extras = DEFAULT_EXTRAS
    picks = tuple(params.get("m", "").split(","))
    materials = picks if len(picks) == len(MATERIAL_LAYERS) and all(_KEY.match(k) for k in picks) else None
    return SharedDesign(shape, length, width, extras, materials)
