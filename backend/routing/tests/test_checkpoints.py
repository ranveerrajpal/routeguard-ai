"""Tests for checkpoint sampling, arrival times, timezone + unit handling."""

from datetime import datetime, timedelta, timezone

from routing.services import checkpoint_service, weather_service

METERS_PER_MILE = 1609.344


def _synthetic_route():
    """A straight 100-mile route: 2 segments of 50 mi / 3600 s each."""
    seg_m = 50 * METERS_PER_MILE
    return {
        "coordinates": [[0.0, 0.0], [1.0, 0.0], [2.0, 0.0]],  # [lon, lat]
        "segment_distances_m": [seg_m, seg_m],
        "segment_durations_s": [3600.0, 3600.0],
        "total_distance_m": 2 * seg_m,
        "total_distance_mi": 100.0,
        "total_duration_s": 7200.0,
    }


def test_checkpoint_interpolation_and_distances():
    dep = datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc)
    cps = checkpoint_service.generate_checkpoints(_synthetic_route(), 25, dep)

    dists = [c["distance_from_origin_mi"] for c in cps]
    assert dists == [0.0, 25.0, 50.0, 75.0, 100.0]

    # Linear interpolation of coordinates along geometry.
    assert abs(cps[1]["lon"] - 0.5) < 1e-6   # 25 mi -> halfway in segment 1
    assert abs(cps[2]["lon"] - 1.0) < 1e-6   # 50 mi -> vertex
    assert abs(cps[3]["lon"] - 1.5) < 1e-6   # 75 mi -> halfway in segment 2

    assert cps[0]["is_origin"] is True
    assert cps[-1]["is_destination"] is True


def test_checkpoint_arrival_times_use_segment_durations():
    dep = datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc)
    cps = checkpoint_service.generate_checkpoints(_synthetic_route(), 25, dep)
    # 25 mi -> 1800 s -> +30 min; 50 mi -> 3600 s -> +1 h; 100 mi -> +2 h.
    assert cps[1]["arrival_time"] == dep + timedelta(minutes=30)
    assert cps[2]["arrival_time"] == dep + timedelta(hours=1)
    assert cps[-1]["arrival_time"] == dep + timedelta(hours=2)


def test_final_partial_segment():
    # 60-mile route with 25-mi interval -> final 10-mi partial segment.
    seg_m = 60 * METERS_PER_MILE
    route = {
        "coordinates": [[0.0, 0.0], [1.0, 0.0]],
        "segment_distances_m": [seg_m],
        "segment_durations_s": [3600.0],
        "total_distance_m": seg_m,
        "total_distance_mi": 60.0,
        "total_duration_s": 3600.0,
    }
    dep = datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc)
    cps = checkpoint_service.generate_checkpoints(route, 25, dep)
    dists = [c["distance_from_origin_mi"] for c in cps]
    assert dists == [0.0, 25.0, 50.0, 60.0]  # includes partial final to destination


def test_duration_fallback_when_annotations_missing():
    # No segment_durations -> proportional split of total duration.
    seg_m = 50 * METERS_PER_MILE
    route = {
        "coordinates": [[0.0, 0.0], [1.0, 0.0], [2.0, 0.0]],
        "segment_distances_m": [seg_m, seg_m],
        "segment_durations_s": [],  # missing
        "total_distance_m": 2 * seg_m,
        "total_distance_mi": 100.0,
        "total_duration_s": 7200.0,
    }
    dep = datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc)
    cps = checkpoint_service.generate_checkpoints(route, 50, dep)
    # 50 mi is half the distance -> half the time -> +1 h.
    assert cps[1]["arrival_time"] == dep + timedelta(hours=1)


# --------------------------------------------------------------- UNIT CONVERSIONS
def test_weather_unit_conversions():
    raw = {
        "hourly": {
            "time": ["2026-12-21T14:00"],
            "wind_speed_10m": [100.0],   # km/h -> 62.14 mph
            "precipitation": [25.4],
            "rain": [25.4],              # mm -> 1.0 inch
            "snowfall": [2.54],          # cm -> 1.0 inch
            "temperature_2m": [0.0],     # C -> 32 F
            "weather_code": [61],
        }
    }
    series = weather_service._normalize_location(raw)
    entry = series["2026-12-21T14:00"]
    assert abs(entry["wind_mph"] - 62.14) < 0.01
    assert abs(entry["rain_in_hr"] - 1.0) < 1e-6
    assert abs(entry["snow_in_hr"] - 1.0) < 1e-6
    assert abs(entry["temperature_f"] - 32.0) < 1e-6
    assert entry["weather_label"] == "Slight rain"


def test_missing_values_not_zeroed():
    raw = {
        "hourly": {
            "time": ["2026-12-21T14:00"],
            "wind_speed_10m": [None],
            "precipitation": [None],
            "rain": [None],
            "snowfall": [None],
            "temperature_2m": [None],
            "weather_code": [None],
        }
    }
    series = weather_service._normalize_location(raw)
    reading = weather_service.reading_at(series, datetime(2026, 12, 21, 14, 0, tzinfo=timezone.utc))
    assert reading["available"] is False  # not silently zeroed to LOW


# --------------------------------------------------------------- TIMEZONE
def test_reading_at_converts_timezone():
    series = {
        "2026-12-21T14:00": {
            "wind_mph": 10.0, "rain_in_hr": 0.0, "snow_in_hr": 0.0,
            "temperature_f": 40.0, "weather_code": 0, "weather_label": "Clear sky",
        }
    }
    # 09:00 at UTC-5 == 14:00 UTC.
    eastern = timezone(timedelta(hours=-5))
    when = datetime(2026, 12, 21, 9, 0, tzinfo=eastern)
    reading = weather_service.reading_at(series, when)
    assert reading["available"] is True
    assert reading["time_utc"] == "2026-12-21T14:00"


def test_reading_outside_window_is_unavailable():
    series = {"2026-12-21T14:00": {"wind_mph": 10.0, "rain_in_hr": 0.0, "snow_in_hr": 0.0, "temperature_f": 40.0, "weather_code": 0, "weather_label": "Clear"}}
    when = datetime(2026, 12, 25, 14, 0, tzinfo=timezone.utc)  # far outside
    reading = weather_service.reading_at(series, when)
    assert reading["available"] is False
    assert "forecast window" in reading["reason"]
