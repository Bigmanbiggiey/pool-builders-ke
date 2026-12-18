"""SVG plan paths for BlueprintReveal, drawn to scale from a project's length and width."""

from decimal import Decimal


def plan_drawing(length_m: Decimal | None, width_m: Decimal | None) -> dict | None:
    if not length_m or not width_m:
        return None
    length, width = float(length_m), float(width_m)
    view_w, view_h, margin = 800, 500, 90
    scale = min((view_w - 2 * margin) / length, (view_h - 2 * margin) / width)
    w, h = length * scale, width * scale
    x0, y0 = (view_w - w) / 2, (view_h - h) / 2
    x1, y1 = x0 + w, y0 + h
    deck = 22
    paths = [
        f"M{x0:.1f} {y0:.1f} H{x1:.1f} V{y1:.1f} H{x0:.1f} Z",
        f"M{x0 - deck:.1f} {y0 - deck:.1f} H{x1 + deck:.1f} V{y1 + deck:.1f} H{x0 - deck:.1f} Z",
        # length dimension line with end ticks
        f"M{x0:.1f} {y1 + 50:.1f} H{x1:.1f} M{x0:.1f} {y1 + 42:.1f} V{y1 + 58:.1f} M{x1:.1f} {y1 + 42:.1f} V{y1 + 58:.1f}",
        # width dimension line with end ticks
        f"M{x1 + 50:.1f} {y0:.1f} V{y1:.1f} M{x1 + 42:.1f} {y0:.1f} H{x1 + 58:.1f} M{x1 + 42:.1f} {y1:.1f} H{x1 + 58:.1f}",
    ]
    fmt = lambda v: f"{v:g}"  # noqa: E731
    return {
        "paths": paths,
        "viewBox": f"0 0 {view_w} {view_h}",
        "labels": [
            {"x": round((x0 + x1) / 2), "y": round(y1 + 78), "text": f"{fmt(length)} m"},
            {"x": round(x1 + 64), "y": round((y0 + y1) / 2), "text": f"{fmt(width)} m"},
        ],
        "label": f"Plan of the pool, {fmt(length)} by {fmt(width)} metres",
    }
