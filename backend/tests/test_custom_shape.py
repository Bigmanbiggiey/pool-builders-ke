"""Custom shapes from the free-form editor, read on the server. The same shapes and figures are
checked in frontend/src/__tests__/custom.test.tsx."""

from core.custom_shape import parse_custom
from core.designer import parse_design

U = "0,0;9,0;9,6;6,6;6,2;3,2;3,6;0,6;s7"
ROUNDED_L = "0,0;10,0r2;10,2.5;4.2,2.5r0.8;4.2,5;0,5;s5"


def test_round_trip_and_normalising():
    assert parse_custom(U).param == U
    # Offset and the other way round: moved to 0, 0 and turned round, steps still on the same side.
    c = parse_custom("2,1;2,5;10,5;10,1;s3")
    assert min(p[0] for p in c.pts) == 0 and min(p[1] for p in c.pts) == 0
    a, b = c.pts[c.steps], c.pts[(c.steps + 1) % 4]
    assert a[1] == b[1] == 0


def test_rules():
    assert parse_custom("0,0;4,4;4,0;0,4") is None  # sides cross
    assert parse_custom("0,0;26,0;26,4;0,4") is None  # wider than 25 m
    assert parse_custom("0,0;4,0;4,0.3;0,4") is None  # a side under 0.5 m
    assert parse_custom("0,0;4,0") is None
    assert parse_custom("oops") is None


def test_design_with_custom_shape():
    d = parse_design({"shape": "custom", "c": U, "x": "steps"})
    assert (d.shape, d.length, d.width) == ("custom", 9, 6)
    assert d.query == f"shape=custom&c={U}&x=steps"
    assert d.litres == 50_300  # 42 m² × 1.2 m, to the designer's 400 slices
    assert "Shape: Custom shape\nSize: about 42 m², fits in 9 × 6 m" in d.message
    assert d.title == "A custom-shape pool, about 42 m², fits in 9 × 6 m"


def test_same_figures_as_the_designer():
    d = parse_design({"shape": "custom", "c": ROUNDED_L, "d": "deep-1.2-2.4"})
    assert d.litres == 52_600
    assert d.about == "about 35 m², fits in 10 × 5 m"


def test_broken_custom_falls_back():
    assert parse_design({"shape": "custom", "c": "0,0;4,4;4,0;0,4"}).shape == "rectangle"
    assert parse_design({"shape": "custom"}).shape == "rectangle"
