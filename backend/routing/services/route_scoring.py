"""
Route risk aggregation and the route-recommendation engine.

Two responsibilities:

1. ``aggregate_route_risk`` turns a list of ordered checkpoints (each with a
   cumulative distance from the origin and a final risk level) into
   distance-weighted route statistics.

2. ``rank_routes`` orders routes using the exact lexicographic priority
   required by the assessment, with a safety override for NO_TRAVEL routes.
"""

from __future__ import annotations

import functools
from typing import Dict, List, Optional

from .risk_engine import SEVERITY, NO_TRAVEL, UNKNOWN, LOW, MODERATE, HIGH, SEVERE

# Floating point tolerance for comparing distance-weighted average risk.
AVG_RISK_TOLERANCE = 1e-6
DISTANCE_TOLERANCE_MI = 1e-6

RISK_CATEGORIES = [LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL, UNKNOWN]


def aggregate_route_risk(
    checkpoints: List[Dict],
    total_distance_mi: float,
    total_duration_s: float,
) -> Dict:
    """Aggregate checkpoint risks into distance-weighted route statistics.

    ``checkpoints`` must be ordered by ``distance_from_origin_mi`` ascending
    and should include the origin (distance 0) and destination
    (distance == total_distance_mi) as endpoints. Each checkpoint dict must
    contain ``distance_from_origin_mi`` and ``final_risk``.

    Segment-assignment method (documented):
      Each segment between two consecutive checkpoints is assigned the risk of
      its *downstream* checkpoint (the one the truck is driving toward). The
      first segment (origin -> first interior checkpoint) therefore carries the
      first interior checkpoint's risk. This guarantees that the sum of all
      per-category miles equals the total route distance exactly.
    """
    miles_by_category: Dict[str, float] = {cat: 0.0 for cat in RISK_CATEGORIES}

    weighted_score_sum = 0.0
    scored_distance = 0.0  # distance over checkpoints with known risk
    max_risk = LOW
    has_unknown = False

    ordered = sorted(checkpoints, key=lambda c: c["distance_from_origin_mi"])

    for i in range(len(ordered) - 1):
        upstream = ordered[i]
        downstream = ordered[i + 1]
        seg_distance = (
            downstream["distance_from_origin_mi"]
            - upstream["distance_from_origin_mi"]
        )
        if seg_distance <= 0:
            continue

        seg_risk = downstream["final_risk"]
        miles_by_category[seg_risk] += seg_distance

        if seg_risk == UNKNOWN:
            has_unknown = True
            # Unknown distance is excluded from the weighted average but tracked
            # so the route can be flagged as incomplete.
            continue

        weighted_score_sum += seg_distance * SEVERITY[seg_risk]
        scored_distance += seg_distance
        if SEVERITY[seg_risk] > SEVERITY[max_risk]:
            max_risk = seg_risk

    average_risk = (
        weighted_score_sum / scored_distance if scored_distance > 0 else 0.0
    )

    no_travel_miles = miles_by_category[NO_TRAVEL]
    unknown_miles = miles_by_category[UNKNOWN]

    return {
        "total_distance_mi": round(total_distance_mi, 2),
        "total_duration_s": total_duration_s,
        "miles_low": round(miles_by_category[LOW], 2),
        "miles_moderate": round(miles_by_category[MODERATE], 2),
        "miles_high": round(miles_by_category[HIGH], 2),
        "miles_severe": round(miles_by_category[SEVERE], 2),
        "miles_no_travel": round(no_travel_miles, 2),
        "miles_unknown": round(unknown_miles, 2),
        "average_risk": round(average_risk, 4),
        "max_risk": NO_TRAVEL if no_travel_miles > 0 else max_risk,
        "has_no_travel": no_travel_miles > DISTANCE_TOLERANCE_MI,
        "has_unknown": has_unknown,
        "assessment_complete": not has_unknown,
    }


def _compare_routes(a: Dict, b: Dict) -> int:
    """Lexicographic comparator. Returns -1 if a ranks ahead of b, +1 if behind.

    Safety override first: a route with zero NO_TRAVEL miles always ranks
    ahead of a route that contains any NO_TRAVEL miles. Only when both routes
    share the same NO_TRAVEL eligibility do we apply the four ranking
    criteria.
    """
    stats_a = a["statistics"]
    stats_b = b["statistics"]

    # --- Safety override: eligible (no NO_TRAVEL) routes rank first ---
    a_blocked = 1 if stats_a["has_no_travel"] else 0
    b_blocked = 1 if stats_b["has_no_travel"] else 0
    if a_blocked != b_blocked:
        return -1 if a_blocked < b_blocked else 1

    # --- PRIORITY 1: fewest SEVERE-risk miles ---
    if abs(stats_a["miles_severe"] - stats_b["miles_severe"]) > DISTANCE_TOLERANCE_MI:
        return -1 if stats_a["miles_severe"] < stats_b["miles_severe"] else 1

    # --- PRIORITY 2: fewest HIGH-risk miles ---
    if abs(stats_a["miles_high"] - stats_b["miles_high"]) > DISTANCE_TOLERANCE_MI:
        return -1 if stats_a["miles_high"] < stats_b["miles_high"] else 1

    # --- PRIORITY 3: lowest distance-weighted average risk ---
    if abs(stats_a["average_risk"] - stats_b["average_risk"]) > AVG_RISK_TOLERANCE:
        return -1 if stats_a["average_risk"] < stats_b["average_risk"] else 1

    # --- PRIORITY 4: shortest travel time ---
    if stats_a["total_duration_s"] != stats_b["total_duration_s"]:
        return -1 if stats_a["total_duration_s"] < stats_b["total_duration_s"] else 1

    return 0


def rank_routes(routes: List[Dict]) -> List[Dict]:
    """Return routes sorted best-first using the lexicographic policy."""
    return sorted(routes, key=functools.cmp_to_key(_compare_routes))


def build_recommendation(ranked_routes: List[Dict]) -> Dict:
    """Produce a human-readable recommendation from ranked routes.

    Generates the explanation dynamically from the actual calculated stats and
    applies the NO_TRAVEL safety policy.
    """
    if not ranked_routes:
        return {
            "recommended_route_id": None,
            "all_routes_no_travel": False,
            "any_route_safe": False,
            "headline": "No routes were available to evaluate.",
            "explanation": "The routing provider returned no usable routes.",
        }

    winner = ranked_routes[0]
    w_stats = winner["statistics"]
    all_no_travel = all(r["statistics"]["has_no_travel"] for r in ranked_routes)
    winner_safe = not w_stats["has_no_travel"]

    reasons: List[str] = []

    if all_no_travel:
        headline = (
            "No route is safe to travel under the evaluated conditions."
        )
        reasons.append(
            "Every available route contains one or more NO-TRAVEL segments "
            "(e.g. wind >= 55 mph, or severe wind with a heavy load)."
        )
        reasons.append(
            f"{winner['name']} is ranked first only as the least-bad option "
            f"({w_stats['miles_no_travel']:.1f} no-travel mi, "
            f"{w_stats['miles_severe']:.1f} severe mi), but it must not be "
            f"driven until conditions improve."
        )
    else:
        headline = f"{winner['name']} is the recommended route."
        # Compare against the next distinct route to explain WHY it won.
        runner_up: Optional[Dict] = ranked_routes[1] if len(ranked_routes) > 1 else None
        if runner_up:
            r_stats = runner_up["statistics"]
            if w_stats["miles_severe"] + DISTANCE_TOLERANCE_MI < r_stats["miles_severe"]:
                reasons.append(
                    f"It has fewer severe-weather miles "
                    f"({w_stats['miles_severe']:.1f} vs "
                    f"{r_stats['miles_severe']:.1f} mi) than the next-best route."
                )
            elif w_stats["miles_high"] + DISTANCE_TOLERANCE_MI < r_stats["miles_high"]:
                reasons.append(
                    f"It ties on severe miles but has fewer high-risk miles "
                    f"({w_stats['miles_high']:.1f} vs {r_stats['miles_high']:.1f} mi)."
                )
            elif w_stats["average_risk"] + AVG_RISK_TOLERANCE < r_stats["average_risk"]:
                reasons.append(
                    f"It ties on severe and high-risk miles but carries a lower "
                    f"distance-weighted average risk "
                    f"({w_stats['average_risk']:.2f} vs {r_stats['average_risk']:.2f})."
                )
            else:
                hrs = w_stats["total_duration_s"] / 3600.0
                reasons.append(
                    f"Risk exposure is comparable across routes, so the shortest "
                    f"travel time ({hrs:.1f} h) is the deciding factor."
                )
        else:
            reasons.append("It is the only route evaluated.")

        if winner_safe:
            reasons.append(
                f"It contains zero NO-TRAVEL segments "
                f"({w_stats['miles_severe']:.1f} severe mi, "
                f"{w_stats['miles_high']:.1f} high-risk mi)."
            )

    if w_stats["has_unknown"]:
        reasons.append(
            "Note: some checkpoint weather was unavailable, so this route's "
            "assessment is incomplete. Treat the recommendation conservatively."
        )

    return {
        "recommended_route_id": winner["id"],
        "all_routes_no_travel": all_no_travel,
        "any_route_safe": any(not r["statistics"]["has_no_travel"] for r in ranked_routes),
        "winner_contains_no_travel": w_stats["has_no_travel"],
        "winner_assessment_complete": w_stats["assessment_complete"],
        "headline": headline,
        "explanation": " ".join(reasons),
    }
