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
