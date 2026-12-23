"""Boundary tests for the weather-risk engine (the graded core)."""

import pytest

from routing.services.risk_engine import (
    HIGH,
    LOW,
    MODERATE,
    NO_TRAVEL,
    SEVERE,
    UNKNOWN,
    calculate_checkpoint_risk,
    classify_rain,
    classify_snow,
    classify_wind,
)

CALM = dict(rain=0.0, snow=0.0)  # negligible non-wind hazards


# --------------------------------------------------------------------------- WIND
@pytest.mark.parametrize(
    "wind,expected",
    [
        (24.9, LOW),
        (25, MODERATE),
        (34.9, MODERATE),
        (35, HIGH),
        (44.9, HIGH),
        (45, SEVERE),
        (54.9, SEVERE),
        (55, NO_TRAVEL),
    ],
)
def test_wind_boundaries(wind, expected):
    assert classify_wind(wind) == expected


# --------------------------------------------------------------------------- RAIN
@pytest.mark.parametrize(
    "rain,expected",
    [
        (0.09, LOW),
        (0.10, MODERATE),
        (0.25, MODERATE),
        (0.26, HIGH),
        (0.50, HIGH),
        (0.51, SEVERE),
        (1.00, SEVERE),
        (1.01, NO_TRAVEL),
    ],
)
def test_rain_boundaries(rain, expected):
    assert classify_rain(rain) == expected


# --------------------------------------------------------------------------- SNOW
@pytest.mark.parametrize(
    "snow,expected",
    [
        (0.49, LOW),
        (0.50, MODERATE),
        (1.00, MODERATE),
        (1.01, HIGH),
        (2.00, HIGH),
        (2.01, SEVERE),
        (3.00, SEVERE),
        (3.01, NO_TRAVEL),
    ],
)
def test_snow_boundaries(snow, expected):
    assert classify_snow(snow) == expected


# --------------------------------------------------------------------------- LOAD
def test_load_wind50_at_30000_stays_severe():
    r = calculate_checkpoint_risk(50, 0, 0, 30_000)
    assert r["final_risk"] == SEVERE
    assert r["no_travel"] is False


def test_load_wind50_at_30001_upgrades_to_no_travel():
    r = calculate_checkpoint_risk(50, 0, 0, 30_001)
    assert r["final_risk"] == NO_TRAVEL
    assert r["no_travel"] is True


def test_load_wind40_at_40000_stays_high():
    r = calculate_checkpoint_risk(40, 0, 0, 40_000)
    assert r["final_risk"] == HIGH


def test_load_wind40_at_40001_upgrades_to_severe():
    r = calculate_checkpoint_risk(40, 0, 0, 40_001)
    assert r["final_risk"] == SEVERE


@pytest.mark.parametrize("load", [0, 30_000, 40_000, 80_000, 200_000])
def test_wind55_always_no_travel(load):
    r = calculate_checkpoint_risk(55, 0, 0, load)
    assert r["final_risk"] == NO_TRAVEL
    assert r["no_travel"] is True


# --------------------------------------------------------- AGGREGATION / HAZARD MIX
def test_highest_hazard_wins_no_averaging():
    # Low wind, low rain, but SEVERE snow -> overall SEVERE (never averaged down).
    r = calculate_checkpoint_risk(10, 0.0, 2.5, 10_000)
    assert r["snow_risk"] == SEVERE
    assert r["base_risk"] == SEVERE
    assert r["final_risk"] == SEVERE


def test_base_risk_is_max_of_three():
    r = calculate_checkpoint_risk(30, 0.30, 0.0, 10_000)  # MODERATE wind, HIGH rain
    assert r["wind_risk"] == MODERATE
    assert r["rain_risk"] == HIGH
    assert r["base_risk"] == HIGH


def test_risk_score_matches_level():
    r = calculate_checkpoint_risk(46, 0, 0, 10_000)  # SEVERE wind
    assert r["final_risk"] == SEVERE
    assert r["risk_score"] == 3


def test_reasons_present():
    r = calculate_checkpoint_risk(50, 0, 0, 35_000)
    assert any("NO TRAVEL" in reason for reason in r["risk_reasons"])


# --------------------------------------------------------------- MISSING DATA
def test_missing_weather_is_unknown_not_low():
    r = calculate_checkpoint_risk(None, None, None, 10_000)
    assert r["final_risk"] == UNKNOWN
    assert r["risk_score"] == -1
    assert r["no_travel"] is False


def test_partial_missing_weather_is_unknown():
    r = calculate_checkpoint_risk(30, None, 0.0, 10_000)
    assert r["final_risk"] == UNKNOWN
