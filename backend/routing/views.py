"""API views for RouteGuard AI."""

import logging
from datetime import timezone

from django.utils.timezone import is_naive, make_aware
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .serializers import AnalyzeRequestSerializer, ForecastRequestSerializer
from .services import analysis_service, poi_service, weather_service
from .services.geocoding_service import GeocodingError, autocomplete
from .services.routing_service import RoutingError

logger = logging.getLogger(__name__)


@api_view(["GET"])
def health(request):
    return Response(
        {
            "status": "ok",
            "service": "RouteGuard AI",
            "providers": {
                "routing": "OSRM",
                "geocoding": "Nominatim",
                "weather": "Open-Meteo",
            },
        }
    )


@api_view(["GET"])
def autocomplete_view(request):
    query = request.query_params.get("q", "")
    try:
        return Response({"results": autocomplete(query)})
    except GeocodingError as exc:
        return Response(
            {"error": "Geocoding service unavailable.", "detail": str(exc)},
            status=status.HTTP_502_BAD_GATEWAY,
        )


@api_view(["POST"])
def analyze_routes(request):
    serializer = AnalyzeRequestSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(
            {"error": "Invalid request.", "fields": serializer.errors},
            status=status.HTTP_400_BAD_REQUEST,
        )

    data = serializer.validated_data
    departure = data["departure_datetime"]
    if is_naive(departure):
        departure = make_aware(departure, timezone.utc)

    try:
        result = analysis_service.analyze(
            origin_text=data["origin"],
            destination_text=data["destination"],
            departure_dt=departure,
            load_weight_lb=serializer.load_weight_lb,
            interval_miles=int(data["sampling_interval_miles"]),
            want_routes=1 if data.get("fast") else 3,
        )
    except ValueError as exc:  # geocoding / input problems
        return Response({"error": str(exc)}, status=status.HTTP_422_UNPROCESSABLE_ENTITY)
    except (RoutingError,) as exc:
        return Response(
            {"error": "Routing provider error.", "detail": str(exc)},
            status=status.HTTP_502_BAD_GATEWAY,
        )
    except Exception as exc:  # noqa: BLE001
        logger.exception("Unexpected error during analysis")
        return Response(
            {"error": "Internal error during analysis.", "detail": str(exc)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    return Response(result)


@api_view(["GET"])
def poi_nearby(request):
    """Nearby points of interest (parking / fuel / accommodation / repair)."""
    try:
        lat = float(request.query_params["lat"])
        lon = float(request.query_params["lon"])
    except (KeyError, ValueError):
        return Response(
            {"error": "lat and lon query params are required (numbers)."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return Response({"error": "lat/lon out of range."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        radius = int(request.query_params.get("radius", 15000))
    except ValueError:
        radius = 15000
    categories = [
        c.strip() for c in request.query_params.get("categories", "").split(",") if c.strip()
    ]

    try:
        results = poi_service.fetch_pois(lat, lon, radius, categories)
    except poi_service.PoiUnavailable:
        return Response(
            {"error": "Nearby-places service (OpenStreetMap/Overpass) is temporarily unavailable. Please try again shortly."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return Response(
        {
            "count": len(results),
            "radius_m": max(500, min(radius, 40000)),
            "results": results,
            "source": "OpenStreetMap / Overpass",
            "disclaimer": "Facility details are from community OpenStreetMap data and may be incomplete or outdated. Missing fields are shown as unverified.",
        }
    )


@api_view(["GET"])
def weather_forecast(request):
    serializer = ForecastRequestSerializer(data=request.query_params)
    if not serializer.is_valid():
        return Response(
            {"error": "Invalid request.", "fields": serializer.errors},
            status=status.HTTP_400_BAD_REQUEST,
        )
    data = serializer.validated_data
    departure = data["departure_datetime"]
    if is_naive(departure):
        departure = make_aware(departure, timezone.utc)

    from datetime import timedelta

    when = departure + timedelta(hours=data["hours"])
    start = departure.astimezone(timezone.utc).strftime("%Y-%m-%d")
    end = (departure.astimezone(timezone.utc) + timedelta(hours=49)).strftime(
        "%Y-%m-%d"
    )
    series = weather_service.fetch_weather_series(
        [{"lat": data["lat"], "lon": data["lon"]}], start, end
    )
    reading = weather_service.reading_at(series[0] if series else None, when)
    return Response(
        {
            "lat": data["lat"],
            "lon": data["lon"],
            "forecast_time": when.isoformat(),
            "reading": reading,
        }
    )
