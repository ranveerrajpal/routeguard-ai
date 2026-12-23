"""
Weather retrieval via Open-Meteo (keyless).

Open-Meteo supports batching many coordinates in a single request by passing
comma-separated ``latitude`` / ``longitude`` lists, which returns a list of
per-location responses. We use that to avoid one request per checkpoint.

------------------------------------------------------------------------------
UNIT NORMALIZATION (documented)
------------------------------------------------------------------------------
Open-Meteo hourly defaults:
    wind_speed_10m : km/h
    precipitation  : mm   (accumulation within the hour bucket)
    rain           : mm   (accumulation within the hour bucket)
    snowfall       : cm   (accumulation within the hour bucket)
    temperature_2m : degC

The risk engine expects:
    wind  : mph       -> mph        = km/h * 0.621371
    rain  : in/hour   -> inches     = mm   / 25.4
    snow  : in/hour   -> inches     = cm   / 2.54

NOTE ON RATE vs ACCUMULATION:
Open-Meteo returns hourly *accumulation* per 1-hour bucket. Because each bucket
is exactly one hour wide, the hourly accumulation is numerically equal to the
average rate for that hour (e.g. 5 mm accumulated over 1 h == 5 mm/h). We use
this as the hourly intensity and label it accordingly in the API response via
``rate_is_hourly_accumulation = true`` so it is never mistaken for an
instantaneous gauge reading.

If a value is missing (null) for a checkpoint/time, we return
``available = False`` and DO NOT substitute zero.
"""

from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timezone
from typing import Dict, List, Optional

import requests
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

OPEN_METEO_BASE = getattr(
    settings, "OPEN_METEO_BASE_URL", "https://api.open-meteo.com/v1/forecast"
)
TIMEOUT = getattr(settings, "HTTP_TIMEOUT", 30)
MAX_POINTS_PER_REQUEST = 90

KMH_TO_MPH = 0.621371
MM_TO_INCH = 1.0 / 25.4
CM_TO_INCH = 1.0 / 2.54

HOURLY_VARS = [
    "wind_speed_10m",
    "precipitation",
    "rain",
    "snowfall",
    "temperature_2m",
    "weather_code",
]

# Minimal WMO weather-code -> label map for display.
WMO_CODES = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Depositing rime fog",
    51: "Light drizzle", 53: "Moderate drizzle", 55: "Dense drizzle",
    61: "Slight rain", 63: "Moderate rain", 65: "Heavy rain",
    66: "Freezing rain", 67: "Heavy freezing rain",
    71: "Slight snow", 73: "Moderate snow", 75: "Heavy snow", 77: "Snow grains",
    80: "Slight rain showers", 81: "Moderate rain showers", 82: "Violent rain showers",
    85: "Slight snow showers", 86: "Heavy snow showers",
    95: "Thunderstorm", 96: "Thunderstorm w/ slight hail", 99: "Thunderstorm w/ heavy hail",
}


class WeatherError(Exception):
    pass


def _c_to_f(celsius: Optional[float]) -> Optional[float]:
    return None if celsius is None else celsius * 9 / 5 + 32


def _fetch_batch(points: List[Dict], start_date: str, end_date: str) -> List[Dict]:
    """Fetch hourly data for up to MAX_POINTS_PER_REQUEST points."""
    lats = ",".join(f"{p['lat']:.4f}" for p in points)
    lons = ",".join(f"{p['lon']:.4f}" for p in points)
    params = {
        "latitude": lats,
        "longitude": lons,
        "hourly": ",".join(HOURLY_VARS),
        "timezone": "UTC",
        "start_date": start_date,
        "end_date": end_date,
        "wind_speed_unit": "kmh",
        "precipitation_unit": "mm",
    }
    resp = requests.get(OPEN_METEO_BASE, params=params, timeout=TIMEOUT)
    resp.raise_for_status()
    data = resp.json()
    # Single-point requests return an object; multi-point returns a list.
    return data if isinstance(data, list) else [data]


def _normalize_location(raw: Dict) -> Dict:
    """Turn one Open-Meteo location response into a time-indexed series."""
    hourly = raw.get("hourly") or {}
    times = hourly.get("time", []) or []

    def col(name):
        return hourly.get(name, []) or []

    wind = col("wind_speed_10m")
    precip = col("precipitation")
    rain = col("rain")
    snow = col("snowfall")
    temp = col("temperature_2m")
    code = col("weather_code")

    series: Dict[str, Dict] = {}
    for i, t in enumerate(times):
        def at(arr):
            return arr[i] if i < len(arr) else None

        w = at(wind)
        r = at(rain)
        # Prefer explicit "rain"; if null fall back to total precipitation.
        r_val = r if r is not None else at(precip)
        s = at(snow)
        tp = at(temp)
        c = at(code)

        series[t] = {
            "wind_mph": round(w * KMH_TO_MPH, 2) if w is not None else None,
            "rain_in_hr": round(r_val * MM_TO_INCH, 4) if r_val is not None else None,
            "snow_in_hr": round(s * CM_TO_INCH, 4) if s is not None else None,
            "temperature_f": round(_c_to_f(tp), 1) if tp is not None else None,
            "weather_code": int(c) if c is not None else None,
            "weather_label": WMO_CODES.get(int(c), "Unknown") if c is not None else None,
        }
    return series


def fetch_weather_series(
    points: List[Dict], start_date: str, end_date: str
) -> List[Optional[Dict]]:
    """Fetch normalized hourly weather series for each point.

    ``points`` is a list of {"lat", "lon"}. ``start_date`` / ``end_date`` are
    ISO dates (YYYY-MM-DD) in UTC. Returns a list aligned to ``points``; an
    element is None if that location's data could not be retrieved.
    """
    if not points:
        return []

    raw_key = f"{start_date}:{end_date}:" + ";".join(
        f"{p['lat']:.3f},{p['lon']:.3f}" for p in points
    )
    cache_key = "wx:" + hashlib.md5(raw_key.encode("utf-8")).hexdigest()
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    results: List[Optional[Dict]] = []
    for i in range(0, len(points), MAX_POINTS_PER_REQUEST):
        batch = points[i : i + MAX_POINTS_PER_REQUEST]
        try:
            raw_list = _fetch_batch(batch, start_date, end_date)
        except requests.RequestException as exc:
            logger.error("Open-Meteo request failed: %s", exc)
            results.extend([None] * len(batch))
            continue

        for raw in raw_list:
            try:
                results.append(_normalize_location(raw))
            except Exception as exc:  # noqa: BLE001 - never let one point break all
                logger.warning("Failed to normalize weather location: %s", exc)
                results.append(None)

    cache.set(cache_key, results, timeout=60 * 30)  # 30-minute forecast cache
    return results


def reading_at(series: Optional[Dict], when: datetime) -> Dict:
    """Return the normalized weather reading nearest the given hour.

    ``when`` is a tz-aware datetime. Open-Meteo hourly keys look like
    ``2026-12-21T14:00`` in UTC. Returns a reading dict with
    ``available`` flag; when the time is outside the fetched/forecast window
    the reading is marked unavailable (never fabricated).
    """
    if not series:
        return {"available": False, "reason": "No weather data for this location."}

    when_utc = when.astimezone(timezone.utc)
    key = when_utc.strftime("%Y-%m-%dT%H:00")
    entry = series.get(key)

    if entry is None:
        return {
            "available": False,
            "reason": "Requested time is outside the available forecast window.",
            "requested_time_utc": key,
        }

    if entry["wind_mph"] is None and entry["rain_in_hr"] is None and entry["snow_in_hr"] is None:
        return {
            "available": False,
            "reason": "Provider returned no values for this time.",
            "requested_time_utc": key,
        }

    return {
        "available": True,
        "time_utc": key,
        "rate_is_hourly_accumulation": True,
        **entry,
    }
