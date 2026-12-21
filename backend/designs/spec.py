"""What the design page, its PDF and its WhatsApp button show: the design read back from its saved
link, with the names the frontend shows (materials from the catalogue, the garden summary). Mirrors
materialLines() in lib/materials.ts and gardenSummary() in lib/garden.ts."""

import re
from dataclasses import dataclass, replace

from django.http import QueryDict

from core import content
from core.designer import MATERIAL_LAYERS, SHAPES, SharedDesign, parse_design
from core.pool_metrics import pool_metrics

LAYER_LABELS = {"finish": "Finish", "waterline": "Waterline", "coping": "Coping", "decking": "Deck", "glow": "Light colour"}
_ITEM = re.compile(r"([htg])[\d.]+,[\d.]+")


def read(query: str) -> SharedDesign | None:
    """The saved query as the designer reads it; picks no longer in the catalogue are dropped."""
    shared = parse_design(QueryDict(query))
    if shared and shared.materials:
        cat = content.materials()
        if not cat or not all(any(o["key"] == k for o in cat["layers"][layer]) for layer, k in zip(MATERIAL_LAYERS, shared.materials)):
            shared = replace(shared, materials=None)
    return shared


def _n(v: str) -> str:
    return f"{float(v):g}"


def garden_summary(value: str | None) -> str | None:
    """"20 × 18 m plot, house, 1 tree, gate, boundary wall" from g=20x18:6,9:45:1:h10,4.5;t17,15;g3,18"""
    if not value:
        return None
    size, _pool, _north, wall, items = value.split(":", 4)
    w, length = size.split("x")
    kinds = [m[1] for m in _ITEM.finditer(items)]
    trees, gates = kinds.count("t"), kinds.count("g")
    parts = [f"{_n(w)} × {_n(length)} m plot"]
    if "h" in kinds:
        parts.append("house")
    if trees:
        parts.append("1 tree" if trees == 1 else f"{trees} trees")
    if gates:
        parts.append("gate" if gates == 1 else f"{gates} gates")
    if wall == "1":
        parts.append("boundary wall")
    return ", ".join(parts)


def material_rows(shared: SharedDesign) -> list[tuple[str, str]]:
    """[("Look", "Diani"), ("Finish", "…"), …]; empty when nothing was picked."""
    cat = content.materials() if shared.materials else None
    if not cat:
        return []
    picks = dict(zip(MATERIAL_LAYERS, shared.materials))
    names = {layer: next(o["name"] for o in cat["layers"][layer] if o["key"] == k) for layer, k in picks.items()}
    look = next((lk["name"] for lk in cat["looks"] if all(lk[layer] == picks[layer] for layer in MATERIAL_LAYERS)), None)
    rows = [("Look", look or "my own mix")]
    for layer in MATERIAL_LAYERS:
        if layer == "glow" and "lights" not in shared.extras:
            continue
        rows.append((LAYER_LABELS[layer], names[layer]))
    return rows


@dataclass(frozen=True)
class Spec:
    shared: SharedDesign
    rows: list[tuple[str, str]]
    materials: list[tuple[str, str]]
    garden: str | None
    surface: float
    litres: int

    def message(self, link: str) -> str:
        return self.shared.message_with([f"{k}: {v}" for k, v in self.materials], self.garden, link)


def spec_of(shared: SharedDesign) -> Spec:
    m = pool_metrics(shared.shape, shared.length, shared.width, shared.depth_or_start, shared.custom)
    garden = garden_summary(shared.garden)
    rows = [
        ("For", "A hotel or business" if shared.use == "hotel" else "A home"),
        ("Shape", SHAPES[shared.shape]),
        ("Size", shared.about if shared.custom else f"{shared.size_label}, about {shared.dims}"),
        ("Depth", shared.depth_text),
        ("Water surface", f"about {m.surface:.0f} m²"),
        ("Water", f"about {shared.litres:,} litres"),
        ("Extras", ", ".join(shared.extra_labels) or "None"),
    ]
    if garden:
        rows.append(("Garden sketch", garden))
    return Spec(shared, rows, material_rows(shared), garden, m.surface, shared.litres)
