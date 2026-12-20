"""Custom pool shapes from the free-form editor: the share-link value (c=0,0;8,0r1.5;8,4;0,4;s3), the
rules a shape must keep and its rounded outline. Mirrors frontend/src/lib/custom.ts: keep the two in
step (tests on both sides check the same shapes and figures)."""

import math
import re
from dataclasses import dataclass

MIN_CORNERS, MAX_CORNERS, MIN_EDGE, MAX_LEN, MAX_WID, MAX_ROUND = 3, 16, 0.5, 25.0, 12.0, 5.0
_CORNER = re.compile(r"^(\d{1,2}(?:\.\d{1,2})?),(\d{1,2}(?:\.\d{1,2})?)(?:r(\d(?:\.\d{1,2})?))?$")
_STEPS = re.compile(r"^s(\d{1,2})$")

Pt = tuple[float, float]


@dataclass(frozen=True)
class CustomShape:
    pts: tuple[Pt, ...]
    round: tuple[float, ...]
    steps: int

    @property
    def param(self) -> str:
        def num(n: float) -> str:
            return f"{round(n, 2):g}"

        corners = [f"{num(x)},{num(y)}" + (f"r{num(r)}" if r else "") for (x, y), r in zip(self.pts, self.round)]
        return ";".join([*corners, f"s{self.steps}"])

    @property
    def box(self) -> tuple[float, float]:
        xs, ys = [p[0] for p in self.pts], [p[1] for p in self.pts]
        return round(max(xs) - min(xs), 2), round(max(ys) - min(ys), 2)


def _area2(pts) -> float:
    return sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1]))


def _r2(n: float) -> float:
    return math.floor(n * 100 + 0.5) / 100  # Math.round


def normalise(pts: list[Pt], rnd: list[float], steps: int) -> CustomShape:
    x0, y0 = min(p[0] for p in pts), min(p[1] for p in pts)
    pts = [(_r2(x - x0), _r2(y - y0)) for x, y in pts]
    rnd = [_r2(r) for r in rnd]
    n = len(pts)
    if _area2(pts) < 0:
        pts, rnd, steps = pts[::-1], rnd[::-1], (2 * n - 2 - steps) % n
    return CustomShape(tuple(pts), tuple(rnd), steps % n)


def rounded(c: CustomShape, samples: int = 6) -> list[Pt]:
    """Each rounded corner as a quadratic curve tangent to both edges, at most halfway along each."""
    n, out = len(c.pts), []
    for i, p in enumerate(c.pts):
        r = c.round[i]
        a, b = c.pts[(i - 1) % n], c.pts[(i + 1) % n]
        la, lb = math.dist(a, p), math.dist(b, p)
        if r <= 0 or not la or not lb:
            out.append(p)
            continue
        ua, ub = (a[0] - p[0], a[1] - p[1]), (b[0] - p[0], b[1] - p[1])
        half = math.acos(max(-1.0, min(1.0, (ua[0] * ub[0] + ua[1] * ub[1]) / (la * lb)))) / 2
        if half > math.pi / 2 - 0.01:
            out.append(p)
            continue
        t = min(r / math.tan(half), la / 2, lb / 2)
        s = (p[0] + ua[0] / la * t, p[1] + ua[1] / la * t)
        e = (p[0] + ub[0] / lb * t, p[1] + ub[1] / lb * t)
        for k in range(samples + 1):
            u = k / samples
            m = 1 - u
            out.append((m * m * s[0] + 2 * m * u * p[0] + u * u * e[0], m * m * s[1] + 2 * m * u * p[1] + u * u * e[1]))
    return [p for i, p in enumerate(out)
            if len(out) < 2 or abs(p[0] - out[i - 1][0]) > 1e-9 or abs(p[1] - out[i - 1][1]) > 1e-9]


def _crosses(a: Pt, b: Pt, c: Pt, d: Pt) -> bool:
    def o(p, q, r):
        v = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
        return (v > 0) - (v < 0)

    def on(p, q, r):
        return (min(p[0], q[0]) - 1e-9 <= r[0] <= max(p[0], q[0]) + 1e-9
                and min(p[1], q[1]) - 1e-9 <= r[1] <= max(p[1], q[1]) + 1e-9)

    o1, o2, o3, o4 = o(a, b, c), o(a, b, d), o(c, d, a), o(c, d, b)
    if o1 != o2 and o3 != o4 and o1 and o2 and o3 and o4:
        return True
    return (not o1 and on(a, b, c)) or (not o2 and on(a, b, d)) or (not o3 and on(c, d, a)) or (not o4 and on(c, d, b))


def is_simple(pts) -> bool:
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        for j in range(i + 1, n):
            c, d = pts[j], pts[(j + 1) % n]
            if j == i + 1 or (i == 0 and j == n - 1):
                p, q, r = (a, b, d) if j == i + 1 else (c, a, b)
                u, v = (p[0] - q[0], p[1] - q[1]), (r[0] - q[0], r[1] - q[1])
                if abs(u[0] * v[1] - u[1] * v[0]) < 1e-9 and u[0] * v[0] + u[1] * v[1] > 0:
                    return False
                continue
            if _crosses(a, b, c, d):
                return False
    return True


def keeps_rules(c: CustomShape) -> bool:
    n = len(c.pts)
    if not MIN_CORNERS <= n <= MAX_CORNERS or len(c.round) != n or any(not 0 <= r <= MAX_ROUND for r in c.round):
        return False
    if any(math.dist(p, c.pts[(i + 1) % n]) < MIN_EDGE - 1e-9 for i, p in enumerate(c.pts)):
        return False
    length, width = c.box
    if length > MAX_LEN + 1e-9 or width > MAX_WID + 1e-9 or not is_simple(list(c.pts)):
        return False
    return not any(c.round) or is_simple(rounded(c, 4))


def parse_custom(value: str) -> CustomShape | None:
    if not value or len(value) > 400:
        return None
    parts = value.split(";")
    last = _STEPS.match(parts[-1])
    corners = parts[:-1] if last else parts
    pts, rnd = [], []
    for part in corners:
        m = _CORNER.match(part)
        if not m:
            return None
        pts.append((float(m[1]), float(m[2])))
        rnd.append(float(m[3]) if m[3] else 0.0)
    steps = int(last[1]) if last else 0
    if len(pts) < MIN_CORNERS or steps >= len(pts):
        return None
    c = normalise(pts, rnd, steps)
    return c if keeps_rules(c) else None


def area(c: CustomShape) -> float:
    return abs(_area2(rounded(c, 12))) / 2
