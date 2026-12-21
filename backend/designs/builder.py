"""The builder's view of a saved design (Studio, on the lead): measurements, quantities per material,
the side cut, and the whole spec as text. Worked out from the drawing; never priced."""

from dataclasses import dataclass

from core.designer import SharedDesign
from core.pool_metrics import DROP_FROM, DROP_TO, builder_metrics
from studio.models import BuilderSettings

from .spec import Spec, spec_of


def _n(v: float, places: int = 1) -> str:
    return f"{v:,.{places}f}"


@dataclass(frozen=True)
class BuilderView:
    spec: Spec
    measurements: list[tuple[str, str, str]]  # label, value, note
    quantities: list[tuple[str, str, str]]  # surface, material, amount
    missing: list[str]  # builder settings not set yet, that would add a row
    cut: dict
    text: str


def side_cut(shared: SharedDesign) -> dict:
    """The depth profile along the length, as an SVG path: true scale along the length, depth ×2."""
    d = shared.depth_or_start
    length, k = shared.length, 2
    knees = [(0, d.shallow)]
    if d.mode == "deep" and d.shallow != d.deep:
        knees += [(DROP_FROM * length, d.shallow), (DROP_TO * length, d.deep)]
    knees.append((length, d.shallow if d.mode == "same" else d.deep))
    floor = " L".join(f"{x:.2f} {z * k:.2f}" for x, z in knees)
    deepest = max(d.shallow, d.deep)
    return {
        "box": f"-0.5 -0.6 {length + 1:g} {deepest * k + 1.2:g}",
        "water": f"M0 0 L{floor} L{length:g} 0 Z",
        "wall": f"M0 -0.4 L0 0 L{floor} L{length:g} 0 L{length:g} -0.4",
        "shallow": f"{d.shallow:.1f}", "deep": f"{deepest:.1f}", "length": f"{length:g}",
    }


def builder_view(shared: SharedDesign, settings: BuilderSettings | None = None) -> BuilderView:
    s = (settings or BuilderSettings.load()).as_numbers()
    spec = spec_of(shared)
    m = builder_metrics(shared.shape, shared.length, shared.width, shared.depth_or_start, shared.extras,
                        shared.custom, s["margin"], s["turnover"], s["deck_width"])
    rows = [
        ("Water", f"{_n(m.volume)} m³", f"{m.litres:,} litres, to the top of the walls"),
        ("Water surface", f"{_n(m.surface)} m²", ""),
        ("Floor", f"{_n(m.floor)} m²", "following the slope" if shared.depth_or_start.mode != "same" else ""),
        ("Walls", f"{_n(m.walls)} m²", ""),
        ("Area to finish", f"{_n(m.finish)} m²", "floor and walls; steps not included"),
        ("Waterline", f"{_n(m.waterline)} m", "all round"),
        ("Coping", f"{_n(m.coping)} m", "not along the infinity edge" if shared.shape == "infinity" else ""),
    ]
    if m.dig is not None:
        rows.append(("Digging", f"{_n(m.dig)} m³", f"with your {s['margin']:g} m extra-dig margin, pool only"))
    if m.deck is not None:
        how = f"{m.deck_width:g} m wide" + ("" if s["deck_width"] else ", as drawn in 3D")
        rows.append(("Deck", f"{_n(m.deck)} m²", how))
    if m.steps:
        rows.append(("Steps", f"{m.steps} steps", f"about {m.step_rise:.2f} m high each, as drawn"))
    if m.pump is not None:
        rows.append(("Suggested pump flow", f"{_n(m.pump)} m³/h", f"the whole pool every {s['turnover']:g} hours"))
    if "jacuzzi" in shared.extras:
        rows.append(("Jacuzzi", "Asked for", "size to agree with the customer"))
    if m.lights:
        rows.append(("Underwater lights", f"{m.lights}", "as drawn"))

    names = dict(spec.materials)
    amount = {
        "Finish": f"{_n(m.finish)} m²",
        "Waterline": f"{_n(m.waterline)} m",
        "Coping": f"{_n(m.coping)} m",
        "Deck": f"{_n(m.deck)} m²" if m.deck is not None else "no deck asked for",
        "Light colour": f"{m.lights} lights" if m.lights else "",
    }
    quantities = [(layer, names[layer], amount[layer]) for layer in amount if layer in names and amount[layer]]

    missing = []
    if s["margin"] is None:
        missing.append("extra-dig margin (for the digging volume)")
    if s["turnover"] is None:
        missing.append("turnover hours (for the pump flow)")

    lines = [spec.shared.title, ""]
    lines += [f"{k}: {v}" for k, v in spec.rows]
    lines += [f"{k}: {v}" for k, v in spec.materials]
    lines += ["", "Measurements (from the drawing)"]
    lines += [f"{k}: {v}" + (f" ({note})" if note else "") for k, v, note in rows]
    if quantities:
        lines += ["", "Quantities"]
        lines += [f"{layer}, {name}: {qty}" for layer, name, qty in quantities]
    return BuilderView(spec, rows, quantities, missing, side_cut(shared), "\n".join(lines))
