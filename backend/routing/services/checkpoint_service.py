"""
Checkpoint sampling along real route geometry.

Given a route's geometry plus per-segment distance/duration annotations, this
module places weather checkpoints at a chosen interval (10 / 25 / 50 miles),
interpolating each checkpoint's coordinates ALONG the actual route (never a
straight line between origin and destination) and computing the estimated
travel time to reach it.

Arrival time per checkpoint:
    checkpoint_arrival_time = departure_time + travel_time_to_checkpoint

Travel time uses the route's per-segment durations when available (variable
speed). If segment durations are missing we fall back to a documented
distance-proportional split of the total route duration.
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta
from typing import Dict, List

METERS_PER_MILE = 1609.344
EARTH_RADIUS_M = 6_371_000.0


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance between two points in meters."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(a))


def _build_cumulative(route: Dict):
    """Build cumulative distance (m) and duration (s) arrays for each geometry
    vertex. Falls back to haversine distances / proportional durations when the
    routing provider's annotations are missing or mismatched.

    Returns (coords, cum_dist_m, cum_dur_s, used_segment_durations: bool).
    """
    coords = route["coordinates"]  # [[lon, lat], ...]
    n = len(coords)
    seg_dist = route.get("segment_distances_m") or []
    seg_dur = route.get("segment_durations_s") or []

    have_dist = len(seg_dist) == n - 1
    have_dur = len(seg_dur) == n - 1

    # Per-segment distances: use annotations if aligned, else haversine.
    if not have_dist:
        seg_dist = []
        for i in range(n - 1):
            lon1, lat1 = coords[i]
            lon2, lat2 = coords[i + 1]
            seg_dist.append(_haversine_m(lat1, lon1, lat2, lon2))

    # Per-segment durations: use annotations if aligned, else split the total
    # route duration proportionally to distance (documented fallback).
    used_segment_durations = have_dur
    if not have_dur:
        total_dist = sum(seg_dist) or 1.0
        total_dur = route["total_duration_s"]
        seg_dur = [(d / total_dist) * total_dur for d in seg_dist]

    cum_dist = [0.0]
    cum_dur = [0.0]
    for i in range(n - 1):
        cum_dist.append(cum_dist[-1] + seg_dist[i])
        cum_dur.append(cum_dur[-1] + seg_dur[i])

    return coords, cum_dist, cum_dur, used_segment_durations


def _interpolate_at(coords, cum_dist, cum_dur, target_m: float):
    """Interpolate (lon, lat, cumulative_duration_s) at a target distance (m)."""
    total = cum_dist[-1]
    if target_m <= 0:
        return coords[0][0], coords[0][1], 0.0
    if target_m >= total:
        return coords[-1][0], coords[-1][1], cum_dur[-1]

    # Binary-ish linear scan to find the containing segment.
    lo, hi = 0, len(cum_dist) - 1
    while lo < hi:
        mid = (lo + hi) // 2
        if cum_dist[mid] < target_m:
            lo = mid + 1
        else:
            hi = mid
    i = max(lo - 1, 0)

    seg_len = cum_dist[i + 1] - cum_dist[i]
    frac = (target_m - cum_dist[i]) / seg_len if seg_len > 0 else 0.0

    lon1, lat1 = coords[i]
    lon2, lat2 = coords[i + 1]
    lon = lon1 + frac * (lon2 - lon1)
    lat = lat1 + frac * (lat2 - lat1)
    dur = cum_dur[i] + frac * (cum_dur[i + 1] - cum_dur[i])
    return lon, lat, dur


def generate_checkpoints(
    route: Dict,
    interval_miles: float,
    departure_time: datetime,
) -> List[Dict]:
    """Generate ordered checkpoints at ``interval_miles`` along the route.

    Always includes the origin (distance 0) and destination (full distance) as
    endpoints. The final interior->destination segment may be partial; that is
    handled correctly by distance-weighted aggregation downstream.
    """
    coords, cum_dist, cum_dur, used_seg_dur = _build_cumulative(route)
    total_m = cum_dist[-1]
    total_mi = total_m / METERS_PER_MILE
    interval_m = interval_miles * METERS_PER_MILE

    # Target distances: origin, every interval, then destination.
    targets_m: List[float] = [0.0]
    d = interval_m
    while d < total_m - 1.0:  # 1 m epsilon so we don't duplicate the endpoint
        targets_m.append(d)
        d += interval_m
    targets_m.append(total_m)

    checkpoints: List[Dict] = []
    for idx, t_m in enumerate(targets_m):
        lon, lat, dur_s = _interpolate_at(coords, cum_dist, cum_dur, t_m)
        arrival = departure_time + timedelta(seconds=dur_s)
        checkpoints.append(
            {
                "index": idx,
                "distance_from_origin_mi": round(t_m / METERS_PER_MILE, 4),
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "travel_time_to_checkpoint_s": round(dur_s, 1),
                "arrival_time": arrival,  # tz-aware datetime
                "is_origin": idx == 0,
                "is_destination": idx == len(targets_m) - 1,
            }
        )

    return checkpoints
