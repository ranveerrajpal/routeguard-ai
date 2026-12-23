"""
Geocoding + autocomplete via OpenStreetMap Nominatim.

Nominatim is keyless but requires a descriptive User-Agent and asks callers to
keep request volume modest. Results are cached in Django's cache to avoid
hammering the service while the user types.
"""

from __future__ import annotations

import hashlib
import logging
from typing import Dict, List, Optional

import requests
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

NOMINATIM_BASE = getattr(
    settings, "NOMINATIM_BASE_URL", "https://nominatim.openstreetmap.org"
)
USER_AGENT = getattr(
    settings, "GEOCODER_USER_AGENT", "Mozilla/5.0 (compatible; RouteGuardAI/1.0)"
)
TIMEOUT = getattr(settings, "HTTP_TIMEOUT", 15)


class GeocodingError(Exception):
    pass


def _headers() -> Dict[str, str]:
    return {"User-Agent": USER_AGENT, "Accept-Language": "en"}


def _key(prefix: str, value: str) -> str:
    """Build a cache key safe for any cache backend (no spaces/control chars)."""
    digest = hashlib.md5(value.lower().encode("utf-8")).hexdigest()
    return f"{prefix}:{digest}"


def autocomplete(query: str, limit: int = 5) -> List[Dict]:
    """Return a list of place suggestions for an in-progress query."""
    query = (query or "").strip()
    if len(query) < 3:
        return []

    cache_key = _key("geo:ac", f"{query}:{limit}")
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    try:
        resp = requests.get(
            f"{NOMINATIM_BASE}/search",
            params={
                "q": query,
                "format": "jsonv2",
                "limit": limit,
                "addressdetails": 1,
            },
            headers=_headers(),
            timeout=TIMEOUT,
        )
        resp.raise_for_status()
        data = resp.json()
    except requests.RequestException as exc:
        logger.warning("Nominatim autocomplete failed: %s", exc)
        raise GeocodingError(str(exc)) from exc

    results = [
        {
            "label": item.get("display_name"),
            "lat": float(item["lat"]),
            "lon": float(item["lon"]),
            "type": item.get("type"),
        }
        for item in data
        if item.get("lat") and item.get("lon")
    ]
    cache.set(cache_key, results, timeout=60 * 60)
    return results


def geocode(location: str) -> Optional[Dict]:
    """Resolve a free-text location into coordinates. Returns None if unknown.

    Accepts either a place name or a "lat,lon" string.
    """
    location = (location or "").strip()
    if not location:
        return None

    # Allow explicit "lat,lon" input.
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

    try:
        resp = requests.get(
            f"{NOMINATIM_BASE}/search",
            params={"q": location, "format": "jsonv2", "limit": 1},
            headers=_headers(),
            timeout=TIMEOUT,
        )
        resp.raise_for_status()
        data = resp.json()
    except requests.RequestException as exc:
        logger.warning("Nominatim geocode failed: %s", exc)
        raise GeocodingError(str(exc)) from exc

    if not data:
        return None

    item = data[0]
    result = {
        "label": item.get("display_name", location),
        "lat": float(item["lat"]),
        "lon": float(item["lon"]),
    }
    cache.set(cache_key, result, timeout=60 * 60 * 24)
    return result
