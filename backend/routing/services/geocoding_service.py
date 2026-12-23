"""
Geocoding + autocomplete via the Open-Meteo Geocoding API.

Open-Meteo's geocoding endpoint is keyless, has no User-Agent policy, and — unlike
the public Nominatim server — does not block datacenter IPs, so it is reliable from
a deployed backend (Render/Vercel/etc.). It resolves place names (cities, towns,
landmarks) with prefix matching, which is ideal for type-ahead autocomplete. Raw
``lat,lon`` input is still accepted directly without any network call. Results are
cached in Django's cache to keep request volume modest while the user types.
"""

from __future__ import annotations

import hashlib
import logging
from typing import Dict, List, Optional

import requests
from django.conf import settings

from django.core.cache import cache

logger = logging.getLogger(__name__)

GEOCODING_BASE = getattr(
    settings, "OPEN_METEO_GEOCODING_URL", "https://geocoding-api.open-meteo.com/v1"
)
TIMEOUT = getattr(settings, "HTTP_TIMEOUT", 15)


class GeocodingError(Exception):
    pass


def _key(prefix: str, value: str) -> str:
    """Build a cache key safe for any cache backend (no spaces/control chars)."""
    digest = hashlib.md5(value.lower().encode("utf-8")).hexdigest()
    return f"{prefix}:{digest}"


def _label(item: Dict) -> str:
    """Compose a human-readable label like 'Boulder, Colorado, United States'."""
    parts = [item.get("name"), item.get("admin1"), item.get("country")]
    out: List[str] = []
    for p in parts:
        if p and (not out or out[-1] != p):
            out.append(p)
    return ", ".join(out)


def _search(name: str, limit: int) -> List[Dict]:
    """Call the Open-Meteo geocoding search and return its raw results list."""
    try:
        resp = requests.get(
            f"{GEOCODING_BASE}/search",
            params={"name": name, "count": limit, "language": "en", "format": "json"},
            timeout=TIMEOUT,
        )
        resp.raise_for_status()
        data = resp.json()
    except requests.RequestException as exc:
        logger.warning("Open-Meteo geocoding failed: %s", exc)
        raise GeocodingError(str(exc)) from exc
    return data.get("results") or []


def autocomplete(query: str, limit: int = 5) -> List[Dict]:
    """Return a list of place suggestions for an in-progress query."""
    query = (query or "").strip()
    if len(query) < 3:
        return []

    cache_key = _key("geo:ac", f"{query}:{limit}")
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    results = [
        {
            "label": _label(item),
            "lat": float(item["latitude"]),
            "lon": float(item["longitude"]),
            "type": item.get("feature_code"),
        }
        for item in _search(query, limit)
        if item.get("latitude") is not None and item.get("longitude") is not None
    ]
    cache.set(cache_key, results, timeout=60 * 60)
    return results


def geocode(location: str) -> Optional[Dict]:
    """Resolve a free-text location into coordinates. Returns None if unknown.

    Accepts either a place name (or full 'Name, Region, Country' label) or a
    'lat,lon' string.
    """
    location = (location or "").strip()
    if not location:
        return None

    # Allow explicit "lat,lon" input (no network call).
    if "," in location:
        parts = location.split(",")
        if len(parts) == 2:
            try:
                lat, lon = float(parts[0]), float(parts[1])
                if -90 <= lat <= 90 and -180 <= lon <= 180:
                    return {"label": location, "lat": lat, "lon": lon}
            except ValueError:
                pass

    cache_key = _key("geo:g", location)
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    results = _search(location, 1)
    # Fall back to just the first segment of a comma label (e.g. the city name).
    if not results and "," in location:
        results = _search(location.split(",")[0].strip(), 1)
    if not results:
        return None

    item = results[0]
    result = {
        "label": _label(item),
        "lat": float(item["latitude"]),
        "lon": float(item["longitude"]),
    }
    cache.set(cache_key, result, timeout=60 * 60 * 24)
    return result
