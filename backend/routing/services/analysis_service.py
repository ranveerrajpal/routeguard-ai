"""
Top-level orchestration for the /routes/analyze endpoint.

Ties together geocoding -> routing -> checkpoint sampling -> weather ->
risk engine -> route aggregation -> ranking -> recommendation, and shapes the
final API payload (including the per-checkpoint 0-48h forecast matrix used by
the heatmap slider).
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Dict, List

from . import (
    checkpoint_service,
    geocoding_service,
    risk_engine,
    route_scoring,
    routing_service,
    weather_service,
)

logger = logging.getLogger(__name__)

ROUTE_NAMES = ["Route A", "Route B", "Route C", "Route D", "Route E"]
FORECAST_HORIZON_HOURS = 48


def _risk_payload(reading: Dict, load_lb: float) -> Dict:
    """Run the risk engine for a weather reading and return a compact dict."""
    if not reading.get("available"):
        risk = risk_engine.calculate_checkpoint_risk(None, None, None, load_lb)
        return {
            "available": False,
            "reason": reading.get("reason", "Weather unavailable."),
            **risk,
        }
    risk = risk_engine.calculate_checkpoint_risk(
        reading["wind_mph"],
        reading["rain_in_hr"],
        reading["snow_in_hr"],
        load_lb,
    )
    return {
        "available": True,
        "wind_mph": reading["wind_mph"],
        "rain_in_hr": reading["rain_in_hr"],
        "snow_in_hr": reading["snow_in_hr"],
        "temperature_f": reading.get("temperature_f"),
        "weather_code": reading.get("weather_code"),
        "weather_label": reading.get("weather_label"),
        "time_utc": reading.get("time_utc"),
        **risk,
    }


def analyze(
    origin_text: str,
    destination_text: str,
    departure_dt: datetime,
    load_weight_lb: float,
    interval_miles: int,
    want_routes: int = 3,
) -> Dict:
    # --- 1. Geocode endpoints ---
    origin = geocoding_service.geocode(origin_text)
    if not origin:
        raise ValueError(f"Could not geocode origin: '{origin_text}'.")
    destination = geocoding_service.geocode(destination_text)
    if not destination:
        raise ValueError(f"Could not geocode destination: '{destination_text}'.")

    # --- 2. Routes ---
    raw_routes = routing_service.get_routes(
        origin["lat"], origin["lon"], destination["lat"], destination["lon"], want=want_routes
    )

    # --- 3. Checkpoints per route ---
    routes: List[Dict] = []
    all_points: List[Dict] = []  # flat list for a single batched weather fetch
    max_duration_s = 0.0
    for i, raw in enumerate(raw_routes):
        checkpoints = checkpoint_service.generate_checkpoints(
            raw, interval_miles, departure_dt
        )
        max_duration_s = max(max_duration_s, raw["total_duration_s"])
        routes.append(
            {
                "id": f"route-{i}",
                "name": ROUTE_NAMES[i] if i < len(ROUTE_NAMES) else f"Route {i + 1}",
                "coordinates": raw["coordinates"],
                "total_distance_mi": round(raw["total_distance_mi"], 2),
                "total_duration_s": raw["total_duration_s"],
                "summary_roads": raw.get("summary_roads", []),
                "steps": raw.get("steps", []),
                "checkpoints": checkpoints,
            }
        )
        all_points.extend({"lat": c["lat"], "lon": c["lon"]} for c in checkpoints)

    # --- 4. Weather window + single batched fetch ---
    # Covers from departure to the latest possible checkpoint arrival plus the
    # full 48h forecast-slider horizon.
    start = departure_dt.astimezone(timezone.utc)
    end = start + timedelta(seconds=max_duration_s) + timedelta(
        hours=FORECAST_HORIZON_HOURS + 1
    )
    start_date = start.strftime("%Y-%m-%d")
    end_date = end.strftime("%Y-%m-%d")

    series_list = weather_service.fetch_weather_series(all_points, start_date, end_date)

    # --- 5. Risk per checkpoint (at arrival time) + 0-48h forecast matrix ---
    forecast_offsets = list(range(0, FORECAST_HORIZON_HOURS + 1))
    pt = 0
    any_weather = False
    for route in routes:
        for cp in route["checkpoints"]:
            series = series_list[pt] if pt < len(series_list) else None
            pt += 1

            # Primary analysis: weather at this checkpoint's arrival time.
            arrival_reading = weather_service.reading_at(series, cp["arrival_time"])
            risk = _risk_payload(arrival_reading, load_weight_lb)
            if risk["available"]:
                any_weather = True
            cp["weather"] = risk
            cp["final_risk"] = risk["final_risk"]
            cp["arrival_time"] = cp["arrival_time"].isoformat()

            # Forecast matrix: same wall-clock forecast time across the corridor
            # (departure + N hours), used by the heatmap slider.
            matrix = []
            for h in forecast_offsets:
                when = start + timedelta(hours=h)
                r = weather_service.reading_at(series, when)
                rp = _risk_payload(r, load_weight_lb)
                matrix.append(
                    {
                        "hour_offset": h,
                        "time_utc": when.strftime("%Y-%m-%dT%H:00"),
                        "available": rp["available"],
                        "wind_mph": rp.get("wind_mph"),
                        "rain_in_hr": rp.get("rain_in_hr"),
                        "snow_in_hr": rp.get("snow_in_hr"),
                        "final_risk": rp["final_risk"],
                        "risk_score": rp["risk_score"],
                    }
                )
            cp["forecast_matrix"] = matrix

    # --- 6. Aggregate, rank, recommend ---
    for route in routes:
        route["statistics"] = route_scoring.aggregate_route_risk(
            route["checkpoints"],
            route["total_distance_mi"],
            route["total_duration_s"],
        )
        route["eta"] = (
            departure_dt + timedelta(seconds=route["total_duration_s"])
        ).isoformat()

    ranked = route_scoring.rank_routes(routes)
    for rank, route in enumerate(ranked):
        route["rank"] = rank + 1
        route["is_recommended"] = rank == 0

    recommendation = route_scoring.build_recommendation(ranked)

    return {
        "origin": origin,
        "destination": destination,
        "departure_datetime": departure_dt.isoformat(),
        "load_weight_lb": round(load_weight_lb, 2),
        "sampling_interval_miles": interval_miles,
        "forecast_horizon_hours": FORECAST_HORIZON_HOURS,
        "weather_data_available": any_weather,
        "routes": routes,
        "ranking": [r["id"] for r in ranked],
        "recommendation": recommendation,
    }
