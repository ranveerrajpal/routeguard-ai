"""
Routing via OSRM (Open Source Routing Machine).

The public OSRM demo server is keyless and supports:
  * ``alternatives`` to request genuinely different route alternatives.
  * ``overview=full&geometries=geojson`` for full-resolution geometry.
  * ``annotations=distance,duration`` for *per-segment* distance and duration,
    which we use to compute accurate, variable-speed checkpoint arrival times.

If the provider cannot return three distinct alternatives (common for short
trips), we fall back to requesting alternatives with an increased count and,
if still short, document that fewer than three were available rather than
fabricating geometry.
"""

from __future__ import annotations

import logging
import math
from typing import Dict, List, Optional, Tuple

import requests
from django.conf import settings

logger = logging.getLogger(__name__)

OSRM_BASE = getattr(settings, "OSRM_BASE_URL", "https://router.project-osrm.org")
TIMEOUT = getattr(settings, "HTTP_TIMEOUT", 30)

METERS_PER_MILE = 1609.344


class RoutingError(Exception):
    pass


def _parse_route(raw: Dict, index: int) -> Dict:
    """Normalize one OSRM route object.

    OSRM geometry coordinates are [lon, lat]; we keep them in that order for
    GeoJSON compatibility and convert as needed downstream.
    Per-segment annotations live on each leg; for a simple origin->destination
    request there is a single leg whose annotation arrays align with the
    geometry's consecutive-point segments.
    """
    coords = raw["geometry"]["coordinates"]  # [[lon, lat], ...]

    seg_distances_m: List[float] = []
    seg_durations_s: List[float] = []
    for leg in raw.get("legs", []):
        annotation = leg.get("annotation", {}) or {}
        seg_distances_m.extend(annotation.get("distance", []) or [])
        seg_durations_s.extend(annotation.get("duration", []) or [])

    names = [
        s.get("name")
        for leg in raw.get("legs", [])
        for s in leg.get("steps", [])
        if s.get("name")
    ]

    # Turn-by-turn maneuvers (type/modifier/exit/road name/location) for
    # Google-Maps-style guidance, including roundabout exit numbers.
    steps: List[Dict] = []
    for leg in raw.get("legs", []):
        for s in leg.get("steps", []):
            m = s.get("maneuver", {}) or {}
            loc = m.get("location") or [None, None]
            steps.append(
                {
                    "type": m.get("type"),          # turn, roundabout, rotary, fork, merge, …
                    "modifier": m.get("modifier"),  # left, right, slight left, …
                    "exit": m.get("exit"),          # roundabout/rotary exit number
                    "name": s.get("name") or "",    # road name
                    "lng": loc[0],
                    "lat": loc[1],
                    "distance_m": s.get("distance", 0),  # length of this step
                }
            )

    return {
        "index": index,
        "coordinates": coords,
        "segment_distances_m": seg_distances_m,
        "segment_durations_s": seg_durations_s,
        "total_distance_m": raw["distance"],
        "total_distance_mi": raw["distance"] / METERS_PER_MILE,
        "total_duration_s": raw["duration"],
        "summary_roads": names[:8],
        "steps": steps,
    }


def _osrm_request(coords: List[Tuple[float, float]], alternatives: int = 0) -> Dict:
    """Low-level OSRM call. ``coords`` is a list of (lon, lat)."""
    coord_str = ";".join(f"{lon},{lat}" for lon, lat in coords)
    url = f"{OSRM_BASE}/route/v1/driving/{coord_str}"
    params = {
        "overview": "full",
        "geometries": "geojson",
        "steps": "true",
        "annotations": "distance,duration",
    }
    if alternatives:
        params["alternatives"] = alternatives
    try:
        resp = requests.get(url, params=params, timeout=TIMEOUT)
        resp.raise_for_status()
        return resp.json()
    except requests.RequestException as exc:
        logger.error("OSRM routing failed: %s", exc)
        raise RoutingError(f"Routing provider error: {exc}") from exc


def _is_distinct(candidate: Dict, existing: List[Dict]) -> bool:
    """True if candidate differs from all existing routes by > ~3% in either
    distance or duration (so we never present near-identical lines)."""
    for d in existing:
        dist_close = abs(candidate["distance"] - d["distance"]) / max(d["distance"], 1) < 0.03
        dur_close = abs(candidate["duration"] - d["duration"]) / max(d["duration"], 1) < 0.03
        if dist_close and dur_close:
            return False
    return True


def _detour_waypoint(
    o: Tuple[float, float], d: Tuple[float, float], perp_fraction: float
) -> Tuple[float, float]:
    """Return a (lon, lat) waypoint offset perpendicular to the O->D line at its
    midpoint. ``perp_fraction`` scales the offset relative to the O->D span
    (sign selects the side). Used to coax OSRM into a genuinely different but
    still real-road route when native alternatives are unavailable."""
    olon, olat = o
    dlon, dlat = d
    mx, my = (olon + dlon) / 2, (olat + dlat) / 2
    dx, dy = dlon - olon, dlat - olat
    length = math.hypot(dx, dy) or 1e-6
    # Perpendicular unit vector.
    px, py = -dy / length, dx / length
    offset = length * perp_fraction
    return (mx + px * offset, my + py * offset)


def get_routes(
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    want: int = 3,
) -> List[Dict]:
    """Return up to ``want`` genuinely distinct driving routes.

    Strategy:
      1. Ask OSRM for native ``alternatives`` (primary + extras).
      2. Deduplicate near-identical geometries.
      3. If fewer than ``want`` remain, use a documented waypoint fallback:
         route O -> offset-waypoint -> D for several perpendicular offsets.
         Each fallback route is still built from real OSRM road geometry and is
         validated (status Ok, distinct, not an absurd detour) before use.
    """
    o = (origin_lon, origin_lat)
    d = (dest_lon, dest_lat)

    # want=1 (fast reroute) -> no alternatives, no waypoint fallback: one OSRM call.
    data = _osrm_request([o, d], alternatives=max(want - 1, 0))
    if data.get("code") != "Ok" or not data.get("routes"):
        raise RoutingError(f"No route found: {data.get('message', data.get('code'))}")

    distinct: List[Dict] = []
    for raw in data["routes"]:
        if _is_distinct(raw, distinct):
            distinct.append(raw)

    # Shortest route is the reference for detour sanity-checking.
    shortest_m = min(r["distance"] for r in distinct)

    # Fallback: perpendicular via-waypoints on alternating sides, growing offset.
    fallback_offsets = [0.12, -0.12, 0.22, -0.22, 0.35, -0.35]
    i = 0
    while len(distinct) < want and i < len(fallback_offsets):
        wp = _detour_waypoint(o, d, fallback_offsets[i])
        i += 1
        try:
            alt = _osrm_request([o, wp, d])
        except RoutingError:
            continue
        if alt.get("code") != "Ok" or not alt.get("routes"):
            continue
        cand = alt["routes"][0]
        # Validate: reject absurd detours (> 2.5x the shortest route).
        if cand["distance"] > shortest_m * 2.5:
            continue
        if _is_distinct(cand, distinct):
            distinct.append(cand)

    parsed = [_parse_route(r, idx) for idx, r in enumerate(distinct[:want])]
    if not parsed:
        raise RoutingError("Routing provider returned no usable geometry.")
    return parsed
