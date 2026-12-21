"""Reads a shared pool-designer link (/design/?shape=l-shape&size=family&x=steps,deck, or l=9.5&w=4
for a custom size, and m=finish,waterline,coping,deck,light for the material studio's picks), so the
share preview and the no-JS fallback show the same design the island draws.

Mirrors frontend/src/lib/designer.ts (option ids, limits, wording): keep the two in step.
"""

import re
from dataclasses import dataclass
from math import floor, isfinite

from .custom_shape import CustomShape, area, parse_custom
from .pool_metrics import Depth, pool_metrics

SHAPES = {"rectangle": "Rectangle", "l-shape": "L-shape", "freeform": "Freeform", "infinity": "Infinity edge",
          "custom": "Custom shape"}
SHAPE_PHRASE = {"rectangle": "A rectangle", "l-shape": "An L-shape", "freeform": "A freeform", "infinity": "An infinity-edge",
                "custom": "A custom-shape"}
SIZES = {"plunge": ("Plunge", 4.0, 3.0), "family": ("Family", 8.0, 4.0), "large": ("Large", 10.0, 5.0)}
EXTRAS = {"jacuzzi": "Jacuzzi", "steps": "Steps", "lights": "Lights", "deck": "Deck"}
LEN_MIN, LEN_MAX, WID_MIN, WID_MAX, STEP = 2.0, 25.0, 2.0, 12.0, 0.5
KEYS = ("shape", "size", "x", "l", "w", "m", "d", "u", "g", "c")
DEPTH_MODES = ("same", "slope", "deep")
DEPTH_MIN, DEPTH_MAX = 0.6, 3.0
USE_START = {"home": Depth("same", 1.2, 1.2), "hotel": Depth("slope", 1.0, 1.8)}
_NUM = r"(\d{1,2}(?:\.5)?)"
_GARDEN = re.compile(rf"^{_NUM}x{_NUM}:{_NUM},{_NUM}:(\d{{1,3}}):([01]):((?:[htg]{_NUM},{_NUM};?)*)$")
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
    depth: Depth | None = None
    use: str = "home"
    # The garden sketch as its link value (g=…), checked for shape; None without a sketch.
    garden: str | None = None
    # The free-form editor's shape when shape is "custom"; length and width are then its box.
    custom: CustomShape | None = None

    @property
    def depth_or_start(self) -> Depth:
        return self.depth or USE_START[self.use]

    @property
    def depth_text(self) -> str:
        d = self.depth_or_start
        if d.mode == "same" or d.shallow == d.deep:
            return f"{d.shallow:.1f} m all over"
        return f"{d.shallow:.1f} m to {d.deep:.1f} m"

    @property
    def litres(self) -> int:
        return pool_metrics(self.shape, self.length, self.width, self.depth_or_start, self.custom).litres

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
    def about(self) -> str:
        """"about 8 × 4 m", or for a custom shape "about 46 m², fits in 10 × 6 m" (as aboutText)."""
        if self.custom:
            return f"about {floor(area(self.custom) + 0.5)} m², fits in {self.dims}"
        return f"about {self.dims}"

    @property
    def title(self) -> str:
        """"An L-shape pool, about 8 × 4 m" (share previews)."""
        return f"{SHAPE_PHRASE[self.shape]} pool, {self.about}"

    @property
    def extra_labels(self) -> list[str]:
        return [EXTRAS[e] for e in self.extras]

    @property
    def query(self) -> str:
        size = (f"c={self.custom.param}" if self.custom else f"size={self.preset}" if self.preset
                else f"l={_num(self.length)}&w={_num(self.width)}")
        picks = f"&m={','.join(self.materials)}" if self.materials else ""
        depth = f"&d={self.depth.mode}-{_num(self.depth.shallow)}-{_num(self.depth.deep)}" if self.depth else ""
        use = "&u=hotel" if self.use == "hotel" else ""
        garden = f"&g={self.garden}" if self.garden else ""
        return f"shape={self.shape}&{size}&x={','.join(self.extras)}{picks}{depth}{use}{garden}"

    @property
    def message(self) -> str:
        """The WhatsApp text, as designerMessage() writes it (no location yet)."""
        return self.message_with()

    def message_with(self, materials: list[str] | tuple = (), garden: str | None = None, link: str | None = None) -> str:
        """With the material lines, the garden sketch line and the design page's link, where known
        (designs/spec.py works them out from the catalogue)."""
        extras = ", ".join(self.extra_labels) or "none"
        first = ("Hi SPBK! I designed a pool for a hotel or business on your website." if self.use == "hotel"
                 else "Hi SPBK! I designed a pool on your website.")
        return "\n".join([
            first,
            f"Shape: {SHAPES[self.shape]}",
            f"Size: {self.about}" if self.custom else f"Size: {self.size_label}, about {self.dims}",
            f"Depth: {self.depth_text}",
            f"Water: about {self.litres:,} litres",
            f"Extras: {extras}",
            *materials,
            *([f"Garden sketch: {garden}"] if garden else []),
            "Location: (not given yet)",
            *([f"My design: {link}"] if link else []),
            "Please send me a free quote.",
        ])


def parse_design(params) -> SharedDesign | None:
    """None for a plain visit; unknown values fall back to the defaults."""
    if not any(k in params for k in KEYS):
        return None
    shape = params.get("shape", "")
    # A custom shape needs valid corners (c=…); otherwise the default shape.
    custom = parse_custom(params.get("c", "")) if shape == "custom" else None
    shape = shape if shape in SHAPES and (shape != "custom" or custom) else DEFAULT_SHAPE
    size = params.get("size", "")
    length, width = (SIZES[size][1], SIZES[size][2]) if size in SIZES else (DEFAULT_LEN, DEFAULT_WID)
    try:
        l, w = float(params.get("l", "")), float(params.get("w", ""))
        if isfinite(l) and isfinite(w) and l > 0 and w > 0:
            length, width = _fit(l, w)
    except ValueError:
        pass
    if custom:
        length, width = custom.box
    if "x" in params:
        picked = set(params.get("x", "").split(","))
        extras = tuple(e for e in EXTRAS if e in picked)
    else:
        extras = DEFAULT_EXTRAS
    picks = tuple(params.get("m", "").split(","))
    materials = picks if len(picks) == len(MATERIAL_LAYERS) and all(_KEY.match(k) for k in picks) else None
    return SharedDesign(shape, length, width, extras, materials, _depth(params.get("d", "")),
                        "hotel" if params.get("u") == "hotel" else "home",
                        params.get("g") if _GARDEN.match(params.get("g", "")) else None, custom)


def _depth(value: str) -> Depth | None:
    """d=slope-1-1.8: on the 0.1 m grid, inside the limits, deep never shallower (as fitDepth)."""
    m = re.fullmatch(r"(same|slope|deep)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)", value)
    if not m:
        return None

    def tenth(n: float) -> float:
        return floor(min(DEPTH_MAX, max(DEPTH_MIN, n)) * 10 + 0.5) / 10

    shallow = tenth(float(m[2]))
    deep = shallow if m[1] == "same" else max(shallow, tenth(float(m[3])))
    return Depth(m[1], shallow, deep)
