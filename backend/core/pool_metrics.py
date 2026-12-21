"""Measurements worked out from a design: never estimated, never priced. Mirrors
frontend/src/lib/metrics.ts and the outline and depth rules in frontend/src/lib/pool3d/geometry.ts:
keep them in step (tests on both sides check the same numbers). Phase L builds the builder's
measurements on this."""

from dataclasses import dataclass

from .custom_shape import CustomShape, rounded

L_ARM = 0.42
DROP_FROM, DROP_TO = 0.5, 0.8
SLICES = 400
FREEFORM = [
    ((0.5, 0), (0.85, -0.04), (1.02, 0.25), (1, 0.52)),
    ((1, 0.52), (0.98, 0.86), (0.7, 1.02), (0.46, 1)),
    ((0.46, 1), (0.18, 0.98), (-0.02, 0.8), (0, 0.5)),
    ((0, 0.5), (0.02, 0.18), (0.2, 0.02), (0.5, 0)),
]


@dataclass(frozen=True)
class Depth:
    mode: str  # same | slope | deep
    shallow: float
    deep: float


def outline(shape: str, length: float, width: float, samples: int = 32) -> list[tuple[float, float]]:
    if shape == "l-shape":
        arm = L_ARM * length
        return [(0, 0), (length, 0), (length, width / 2), (arm, width / 2), (arm, width), (0, width)]
    if shape == "freeform":
        pts = []
        for p0, p1, p2, p3 in FREEFORM:
            for i in range(samples):
                t = i / samples
                m = 1 - t
                a, b, c, d = m * m * m, 3 * m * m * t, 3 * m * t * t, t * t * t
                pts.append(((a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0]) * length,
                            (a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]) * width))
        return pts
    return [(0, 0), (length, 0), (length, width), (0, width)]


def depth_at(p: Depth, x: float, length: float) -> float:
    t = min(1.0, max(0.0, x / length))
    if p.mode == "same" or p.shallow == p.deep:
        return p.shallow
    if p.mode == "slope":
        return p.shallow + (p.deep - p.shallow) * t
    if t <= DROP_FROM:
        return p.shallow
    if t >= DROP_TO:
        return p.deep
    return p.shallow + (p.deep - p.shallow) * (t - DROP_FROM) / (DROP_TO - DROP_FROM)


def width_at(pts, c: float) -> float:
    ys = []
    for i, a in enumerate(pts):
        b = pts[(i + 1) % len(pts)]
        if (a[0] <= c < b[0]) or (b[0] <= c < a[0]):
            ys.append(a[1] + (c - a[0]) / (b[0] - a[0]) * (b[1] - a[1]))
    ys.sort()
    return sum(ys[i + 1] - ys[i] for i in range(0, len(ys) - 1, 2))


def area(pts) -> float:
    return abs(sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1]))) / 2


@dataclass(frozen=True)
class Metrics:
    surface: float  # m²
    volume: float  # m³
    litres: int  # to the nearest 100


def pool_metrics(shape: str, length: float, width: float, depth: Depth, custom: CustomShape | None = None) -> Metrics:
    # A custom shape's outline as the designer samples it for the readout (16 points per rounded corner).
    pts = rounded(custom, 16) if custom else outline(shape, length, width)
    dx = length / SLICES
    volume = sum(width_at(pts, (i + 0.5) * dx) * depth_at(depth, (i + 0.5) * dx, length) * dx for i in range(SLICES))
    return Metrics(area(pts), volume, int(round(volume * 1000 / 100)) * 100)


# ---------- The builder's measurements (Studio, phase L) ----------
# Worked out from the drawing, never priced. Anything that needs the builder's own figures (extra-dig
# margin, turnover hours, deck width) is left out until the Owner sets them in Studio.

import math as _math

JACUZZI_R = 1.0  # as drawn in the 3D view (lib/pool3d/geometry.ts JACUZZI)
JACUZZI_DECK_X0 = -3.1  # the drawn deck reaches past the jacuzzi: cx - r - 0.5
DRAWN_DECK = 1.5  # DECK_MARGIN in geometry.ts
DRAWN_LIGHTS = 3


def design_outline(shape: str, length: float, width: float, custom: CustomShape | None = None, samples: int = 32):
    return rounded(custom, samples // 2) if custom else outline(shape, length, width, samples)


def perimeter(pts) -> float:
    return sum(_math.dist(p, q) for p, q in zip(pts, pts[1:] + pts[:1]))


def offset(pts, d: float):
    """The outline pushed outwards by d metres, mitred corners capped at 2·d (as offsetOutline)."""
    s = 1 if sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1])) > 0 else -1
    n = len(pts)

    def normal(a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        ln = _math.hypot(dx, dy) or 1
        return (dy / ln * s, -dx / ln * s)

    out = []
    for i, p in enumerate(pts):
        n1, n2 = normal(pts[i - 1], p), normal(p, pts[(i + 1) % n])
        mx, my = n1[0] + n2[0], n1[1] + n2[1]
        ml = _math.hypot(mx, my) or 1
        mx, my = mx / ml, my / ml
        k = d * min(2, 1 / max(0.2, mx * n1[0] + my * n1[1]))
        out.append((p[0] + mx * k, p[1] + my * k))
    return out


def _densify(pts, xs):
    if not xs:
        return list(pts)
    out = []
    for i, a in enumerate(pts):
        b = pts[(i + 1) % len(pts)]
        out.append(a)
        cuts = sorted((x - a[0]) / (b[0] - a[0]) for x in xs if (a[0] < x < b[0]) or (b[0] < x < a[0]))
        out += [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for t in cuts]
    return out


@dataclass(frozen=True)
class BuilderMetrics:
    volume: float  # m³
    litres: int
    surface: float  # m²
    floor: float  # m², following the slope
    walls: float  # m²
    waterline: float  # m, all round
    coping: float  # m, not along an infinity edge
    deck: float | None  # m², None without a deck
    deck_width: float | None  # m, the width the deck area uses
    dig: float | None  # m³, None until the margin is set
    pump: float | None  # m³ per hour, None until the turnover is set
    steps: int
    step_rise: float | None  # m
    lights: int

    @property
    def finish(self) -> float:
        """Floor and walls: what the finish covers (steps not included)."""
        return self.floor + self.walls


def builder_metrics(shape: str, length: float, width: float, depth: Depth, extras, custom: CustomShape | None = None,
                    margin: float | None = None, turnover: float | None = None, deck_width: float | None = None) -> BuilderMetrics:
    pts = design_outline(shape, length, width, custom)
    base = pool_metrics(shape, length, width, depth, custom)
    dx = length / SLICES

    def d(x: float) -> float:
        return depth_at(depth, x, length)

    floor = 0.0
    for i in range(SLICES):
        x = (i + 0.5) * dx
        slope = (d(x + dx / 2) - d(x - dx / 2)) / dx
        floor += width_at(pts, x) * _math.sqrt(1 + slope * slope) * dx
    knees = [DROP_FROM * length, DROP_TO * length] if depth.mode == "deep" and depth.shallow != depth.deep else []
    wall_pts = _densify(pts, knees)
    walls = sum(_math.dist(a, b) * (d(a[0]) + d(b[0])) / 2 for a, b in zip(wall_pts, wall_pts[1:] + wall_pts[:1]))
    waterline = perimeter(pts)
    coping = waterline - (width if shape == "infinity" else 0)

    deck = deck_w = None
    if "deck" in extras:
        deck_w = deck_width or DRAWN_DECK
        x0 = min(-deck_w, JACUZZI_DECK_X0) if "jacuzzi" in extras else -deck_w
        x1 = length if shape == "infinity" else length + deck_w
        box = (x1 - x0) * (width + 2 * deck_w)
        deck = box - base.surface - (_math.pi * JACUZZI_R ** 2 if "jacuzzi" in extras else 0)

    dig = None
    if margin is not None:
        big = offset(pts, margin)
        xs = [p[0] for p in big]
        lo, hi = min(xs), max(xs)
        step = (hi - lo) / SLICES
        dig = sum(width_at(big, lo + (i + 0.5) * step) * (d(lo + (i + 0.5) * step) + margin) * step for i in range(SLICES))

    pump = base.volume / turnover if turnover else None
    has_steps = "steps" in extras and shape != "freeform"
    return BuilderMetrics(
        volume=base.volume, litres=base.litres, surface=base.surface, floor=floor, walls=walls,
        waterline=waterline, coping=coping, deck=deck, deck_width=deck_w, dig=dig, pump=pump,
        steps=3 if has_steps else 0, step_rise=round(depth.shallow / 4, 2) if has_steps else None,
        lights=DRAWN_LIGHTS if "lights" in extras else 0,
    )
