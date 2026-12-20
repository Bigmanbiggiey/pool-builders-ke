"""Phase H on the server: depth, Home / Hotel and the garden sketch in shared links, and the volume
maths (core/pool_metrics.py), which must match the island's (frontend/src/lib/metrics.ts)."""

import pytest

from core.designer import parse_design
from core.pool_metrics import Depth, depth_at, pool_metrics


def test_volume_and_surface_match_the_island():
    # Same figures as frontend/src/__tests__/depth.test.ts.
    assert pool_metrics("rectangle", 8, 4, Depth("same", 1.2, 1.2)).litres == 38_400
    assert pool_metrics("rectangle", 8, 4, Depth("slope", 1.0, 1.8)).litres == 44_800
    deep = pool_metrics("rectangle", 10, 5, Depth("deep", 1.2, 2.4))
    # Flat 1.2 for half, a drop over 30 %, flat 2.4 for the last 20 %: 50 m² × 1.62 m average.
    assert deep.litres == 81_000
    l_shape = pool_metrics("l-shape", 10, 5, Depth("same", 1.0, 1.0))
    assert l_shape.surface == pytest.approx(4.2 * 5 + 5.8 * 2.5)
    assert l_shape.litres == pytest.approx(35_500, abs=100)


def test_depth_profiles():
    slope, drop = Depth("slope", 1.0, 1.8), Depth("deep", 1.2, 2.4)
    assert depth_at(slope, 0, 8) == 1.0 and depth_at(slope, 8, 8) == pytest.approx(1.8)
    assert depth_at(drop, 4, 10) == 1.2 and depth_at(drop, 9, 10) == 2.4
    assert depth_at(drop, 6.5, 10) == pytest.approx(1.8)


def test_shared_link_keeps_depth_use_and_garden():
    params = {"shape": "rectangle", "size": "family", "x": "steps", "d": "slope-1-1.8", "u": "hotel",
              "g": "20x18:6,9:45:1:h10,4.5;t17,15;g3,18"}
    d = parse_design(params)
    assert d.query == "shape=rectangle&size=family&x=steps&d=slope-1-1.8&u=hotel&g=20x18:6,9:45:1:h10,4.5;t17,15;g3,18"
    assert d.message.splitlines()[:5] == [
        "Hi SPBK! I designed a pool for a hotel or business on your website.",
        "Shape: Rectangle",
        "Size: Family, about 8 × 4 m",
        "Depth: 1.0 m to 1.8 m",
        "Water: about 44,800 litres",
    ]


def test_bad_values_fall_back():
    d = parse_design({"shape": "rectangle", "d": "slope-9-0.1", "u": "castle", "g": "<script>"})
    assert d.depth == Depth("slope", 3.0, 3.0)  # clamped, deep never shallower
    assert d.use == "home" and d.garden is None
    assert parse_design({"shape": "rectangle", "d": "bowl-1-2"}).depth is None
    # No depth in the link: the home's starting depth, 1.2 m all over.
    assert "Depth: 1.2 m all over" in parse_design({"shape": "rectangle"}).message
