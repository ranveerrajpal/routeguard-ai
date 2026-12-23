"""
Points-of-interest discovery via the OpenStreetMap Overpass API.

Powers the Rest & Stops, Fuel Finder and Roadside Assistance features. Overpass
is free and keyless but rate-limited, so results are cached server-side
(LocMemCache) and only fetched on demand — never on every GPS update.

All returned fields come straight from OSM tags. Nothing is fabricated: when a
tag (phone, hours, price, truck access, …) is absent we return ``null`` so the
UI can show "Not available / unverified".
"""

from __future__ import annotations

import logging
from typing import Dict, List

import requests
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

# Overpass has several public mirrors with differing availability / anti-abuse
# rules; we try them in order until one answers. Overridable via env.
OVERPASS_URLS = getattr(
    settings,
    "OVERPASS_URLS",
    [
        "https://overpass.kumi.systems/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
        "https://overpass.osm.ch/api/interpreter",
        "https://overpass-api.de/api/interpreter",
    ],
)
# How many full passes over the mirror list before giving up (errors are often
# transient, so a second pass frequently succeeds).
OVERPASS_ATTEMPTS = 2
USER_AGENT = getattr(
    settings, "GEOCODER_USER_AGENT", "Mozilla/5.0 (compatible; RouteGuardAI/1.0)"
)
# overpass-api.de rejects "Mozilla/..." user-agents (406) and wants a real app
# identifier, while Nominatim is the opposite — so Overpass gets its own UA.
OVERPASS_UA = getattr(
    settings, "OVERPASS_UA", "RouteGuardAI/1.0 (weather-aware truck navigation)"
)
TIMEOUT = getattr(settings, "HTTP_TIMEOUT", 30)

EARTH_RADIUS_M = 6_371_000.0


class PoiUnavailable(Exception):
    """All Overpass mirrors failed (temporary) — distinct from an empty area."""

# Logical category -> list of Overpass tag filters (applied to node + way).
CATEGORY_FILTERS: Dict[str, List[str]] = {
    "truck_parking": ['["amenity"="parking"]["hgv"]', '["highway"="rest_area"]', '["highway"="services"]'],
    "fuel": ['["amenity"="fuel"]'],
    "accommodation": [
        '["tourism"="hotel"]',
        '["tourism"="motel"]',
        '["tourism"="guest_house"]',
        '["tourism"="hostel"]',
    ],
    # Roadside repair-type services (OSM does not finely tag towing/battery, so
    # we return real repair shops and derive a service subtype from tags).
    "repair": ['["shop"="car_repair"]', '["shop"="tyres"]', '["shop"="car_parts"]'],
}

ALL_CATEGORIES = list(CATEGORY_FILTERS.keys())


def _haversine_m(lat1, lon1, lat2, lon2) -> float:
    import math

    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(a))


def _subtype(tags: Dict) -> str:
    """Human service subtype derived purely from OSM tags."""
    if tags.get("amenity") == "fuel":
        return "Fuel station"
    if tags.get("shop") == "tyres":
        return "Tyre / puncture repair"
    if tags.get("shop") == "car_parts":
        return "Auto parts"
    if tags.get("shop") == "car_repair":
        return "Vehicle repair / mechanic"
    if tags.get("tourism"):
        return tags["tourism"].replace("_", " ").title()
    if tags.get("highway") in ("rest_area", "services"):
        return "Rest area" if tags["highway"] == "rest_area" else "Service area"
    if tags.get("amenity") == "parking":
        return "Truck parking"
    return "Point of interest"


def _normalize(el: Dict, category: str) -> Dict | None:
    lat = el.get("lat") or (el.get("center") or {}).get("lat")
    lon = el.get("lon") or (el.get("center") or {}).get("lon")
    if lat is None or lon is None:
        return None
    tags = el.get("tags", {}) or {}

    def first(*keys):
        for k in keys:
            if tags.get(k):
                return tags[k]
        return None

    truck_ok = None
    if tags.get("hgv") in ("yes", "designated"):
        truck_ok = True
    elif tags.get("hgv") in ("no", "private"):
        truck_ok = False

    return {
        "id": f"{el.get('type', 'node')}/{el.get('id')}",
        "category": category,
        "subtype": _subtype(tags),
        "name": first("name", "operator", "brand") or _subtype(tags),
        "lat": lat,
        "lon": lon,
        # Everything below is null when the tag is missing (never invented).
        "phone": first("phone", "contact:phone", "contact:mobile"),
        "website": first("website", "contact:website", "url"),
        "opening_hours": tags.get("opening_hours"),
        "operator": tags.get("operator"),
        "brand": tags.get("brand"),
        "truck_accessible": truck_ok,
        "open_24_7": tags.get("opening_hours") == "24/7" or None,
        "fee": tags.get("fee"),
        "toilets": tags.get("toilets"),
        "diesel": (tags.get("fuel:diesel") in ("yes",) or None)
        if tags.get("amenity") == "fuel"
        else None,
        "stars": tags.get("stars"),
        "address": _address(tags),
    }


def _address(tags: Dict) -> str | None:
    parts = [
        tags.get("addr:housenumber"),
        tags.get("addr:street"),
        tags.get("addr:city"),
        tags.get("addr:state"),
    ]
    parts = [p for p in parts if p]
    return ", ".join(parts) or None


def fetch_pois(
    lat: float, lon: float, radius_m: int, categories: List[str]
) -> List[Dict]:
    """Return normalized POIs around (lat, lon), cached server-side."""
    categories = [c for c in categories if c in CATEGORY_FILTERS] or ALL_CATEGORIES
    radius_m = max(500, min(int(radius_m), 40000))

    cache_key = (
        f"poi:{round(lat, 3)}:{round(lon, 3)}:{radius_m}:{','.join(sorted(categories))}"
    )
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    # Build one Overpass query covering all requested categories. ``nwr`` matches
    # nodes, ways and relations in a single statement (lighter than node+way).
    blocks = []
    for cat in categories:
        for filt in CATEGORY_FILTERS[cat]:
            blocks.append(f"nwr{filt}(around:{radius_m},{lat},{lon});")
    ql = f"[out:json][timeout:25];({''.join(blocks)});out center tags 80;"

    headers = {"User-Agent": OVERPASS_UA, "Accept": "application/json"}
    elements = None
    saw_valid_empty = False  # at least one mirror returned a clean empty body
    for _attempt in range(OVERPASS_ATTEMPTS):
        for url in OVERPASS_URLS:
            try:
                resp = requests.post(url, data={"data": ql}, headers=headers, timeout=TIMEOUT)
                if resp.status_code != 200:
                    logger.warning("Overpass %s -> %s", url, resp.status_code)
                    continue
                # Error pages come back as 200 + XML; .json() then raises.
                data = resp.json()
                els = data.get("elements", [])
                if els:
                    elements = els
                    break  # got real data — done
                # Empty + a "remark" = a timed-out/overloaded query (failure).
                if data.get("remark"):
                    logger.warning("Overpass %s remark: %s", url, data["remark"])
                    continue
                # Clean empty: could be a genuinely empty area OR an overloaded
                # mirror. Don't trust a single empty — keep trying other mirrors
                # for real data; only accept empty if everything agrees.
                saw_valid_empty = True
            except (requests.RequestException, ValueError) as exc:
                logger.warning("Overpass %s failed: %s", url, exc)
                continue
        if elements is not None:
            break
    if elements is None:
        if saw_valid_empty:
            elements = []  # all reachable mirrors agree: genuinely nothing here
        else:
            # Every mirror errored — signal temporary unavailability rather than
            # masquerading as "no places found".
            raise PoiUnavailable("All Overpass mirrors are temporarily unavailable.")

    # Map each element back to the category whose filter it matched. Overpass
    # doesn't tell us which block matched, so infer category from tags.
    results: List[Dict] = []
    seen = set()
    for el in elements:
        tags = el.get("tags", {}) or {}
        cat = _infer_category(tags)
        if cat is None:
            continue
        poi = _normalize(el, cat)
        if not poi or poi["id"] in seen:
            continue
        seen.add(poi["id"])
        poi["distance_m"] = round(_haversine_m(lat, lon, poi["lat"], poi["lon"]))
        results.append(poi)

    results.sort(key=lambda p: p["distance_m"])
    results = results[:120]
    # Cache real results for an hour; cache a genuine empty only briefly so a
    # transient blip never sticks for long.
    cache.set(cache_key, results, timeout=60 * 60 if results else 120)
    return results


def _infer_category(tags: Dict) -> str | None:
    if tags.get("amenity") == "fuel":
        return "fuel"
    if tags.get("tourism") in ("hotel", "motel", "guest_house", "hostel"):
        return "accommodation"
    if tags.get("shop") in ("car_repair", "tyres", "car_parts"):
        return "repair"
    if tags.get("amenity") == "parking" and tags.get("hgv"):
        return "truck_parking"
    if tags.get("highway") in ("rest_area", "services"):
        return "truck_parking"
    return None
