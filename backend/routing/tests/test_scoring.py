"""Tests for route aggregation and the lexicographic recommendation engine."""

from routing.services.risk_engine import HIGH, LOW, MODERATE, NO_TRAVEL, SEVERE
from routing.services.route_scoring import (
    aggregate_route_risk,
    build_recommendation,
    rank_routes,
)


def _cp(dist, risk):
    return {"distance_from_origin_mi": dist, "final_risk": risk}


def _route(route_id, name, checkpoints, total_mi, duration_s):
    stats = aggregate_route_risk(checkpoints, total_mi, duration_s)
    return {"id": route_id, "name": name, "statistics": stats}


# --------------------------------------------------------------- AGGREGATION
def test_segment_miles_sum_to_total_including_partial_final():
    # 100-mile route, checkpoints every 25 mi plus a partial final segment.
    checkpoints = [
        _cp(0, LOW),
        _cp(25, LOW),
        _cp(50, HIGH),
        _cp(75, HIGH),
        _cp(100, SEVERE),
    ]
    stats = aggregate_route_risk(checkpoints, 100.0, 3600)
    total = (
        stats["miles_low"]
        + stats["miles_moderate"]
        + stats["miles_high"]
        + stats["miles_severe"]
        + stats["miles_no_travel"]
        + stats["miles_unknown"]
    )
    assert abs(total - 100.0) < 1e-6


def test_partial_final_segment_distance():
    # Downstream-checkpoint assignment: each 25-mi segment takes the risk of
    # the checkpoint it drives toward.
    checkpoints = [_cp(0, LOW), _cp(25, HIGH), _cp(40, SEVERE)]
    stats = aggregate_route_risk(checkpoints, 40.0, 3600)
    assert abs(stats["miles_high"] - 25.0) < 1e-6   # 0->25 -> HIGH
    assert abs(stats["miles_severe"] - 15.0) < 1e-6  # 25->40 -> SEVERE (partial)


def test_distance_weighted_average_risk():
    # 50 mi LOW(0) + 50 mi SEVERE(3) -> average 1.5
    checkpoints = [_cp(0, LOW), _cp(50, LOW), _cp(100, SEVERE)]
    stats = aggregate_route_risk(checkpoints, 100.0, 3600)
    assert abs(stats["average_risk"] - 1.5) < 1e-6


# --------------------------------------------------------------- RANKING
def test_fewer_severe_miles_always_wins():
    # Route B has fewer severe miles even though it has more high-risk miles.
    route_a = _route(
        "A", "A", [_cp(0, LOW), _cp(12, SEVERE), _cp(17, HIGH)], 17, 8 * 3600
    )
    route_b = _route(
        "B", "B", [_cp(0, LOW), _cp(5, SEVERE), _cp(20, HIGH)], 20, 9 * 3600
    )
    ranked = rank_routes([route_a, route_b])
    assert ranked[0]["id"] == "B"


def test_tie_severe_then_fewer_high_wins():
    a = _route("A", "A", [_cp(0, SEVERE), _cp(10, HIGH), _cp(30, LOW)], 30, 3600)
    b = _route("B", "B", [_cp(0, SEVERE), _cp(10, HIGH), _cp(15, HIGH), _cp(30, LOW)], 30, 3600)
    # a: severe 10 (0->10? no). Recompute via downstream assignment below.
    ranked = rank_routes([a, b])
    # Both share equal severe miles; the one with fewer HIGH miles wins.
    assert ranked[0]["statistics"]["miles_high"] <= ranked[1]["statistics"]["miles_high"]


def test_tie_severe_high_then_lower_average_wins():
    # Identical severe/high (none), different average risk.
    a = _route("A", "A", [_cp(0, LOW), _cp(100, MODERATE)], 100, 5 * 3600)
    b = _route("B", "B", [_cp(0, LOW), _cp(100, LOW)], 100, 6 * 3600)
    ranked = rank_routes([a, b])
    assert ranked[0]["id"] == "B"  # lower average risk despite longer time


def test_all_equal_then_shorter_time_wins():
    a = _route("A", "A", [_cp(0, LOW), _cp(100, LOW)], 100, 7 * 3600)
    b = _route("B", "B", [_cp(0, LOW), _cp(100, LOW)], 100, 6 * 3600)
    ranked = rank_routes([a, b])
    assert ranked[0]["id"] == "B"


def test_no_travel_route_cannot_be_labeled_safe():
    blocked = _route("A", "A", [_cp(0, LOW), _cp(50, NO_TRAVEL)], 50, 3600)
    rec = build_recommendation([blocked])
    assert rec["any_route_safe"] is False
    assert rec["winner_contains_no_travel"] is True
    assert "not be driven" in rec["explanation"] or "no route is safe" in rec["headline"].lower()


def test_zero_no_travel_route_takes_precedence():
    # Route A is faster & lower-risk-looking but has NO_TRAVEL miles.
    blocked = _route("A", "A", [_cp(0, LOW), _cp(100, NO_TRAVEL)], 100, 3 * 3600)
    clean = _route("B", "B", [_cp(0, SEVERE), _cp(100, SEVERE)], 100, 10 * 3600)
    ranked = rank_routes([blocked, clean])
    assert ranked[0]["id"] == "B"  # eligible route beats NO_TRAVEL route
    rec = build_recommendation(ranked)
    assert rec["recommended_route_id"] == "B"
    assert rec["any_route_safe"] is True


def test_all_routes_no_travel_flagged():
    a = _route("A", "A", [_cp(0, LOW), _cp(50, NO_TRAVEL)], 50, 3600)
    b = _route("B", "B", [_cp(0, NO_TRAVEL), _cp(60, NO_TRAVEL)], 60, 3600)
    ranked = rank_routes([a, b])
    rec = build_recommendation(ranked)
    assert rec["all_routes_no_travel"] is True
    assert rec["any_route_safe"] is False
