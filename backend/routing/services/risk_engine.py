"""
Centralized weather-risk calculation engine for RouteGuard AI.

This module is the single source of truth for turning normalized weather
readings (wind in mph, rain in in/hr, snow in in/hr) plus a truck's load
weight (in pounds) into a risk classification.

All thresholds are implemented exactly as specified in the assessment,
including the boundary conditions. See the unit tests in
``routing/tests/test_risk_engine.py`` for the full boundary matrix.
"""

from __future__ import annotations

from typing import List, Optional, TypedDict

# ---------------------------------------------------------------------------
# Risk levels and severity ordering (0 = safest, 4 = do not travel)
# ---------------------------------------------------------------------------
LOW = "LOW"
MODERATE = "MODERATE"
HIGH = "HIGH"
SEVERE = "SEVERE"
NO_TRAVEL = "NO_TRAVEL"
UNKNOWN = "UNKNOWN"

# Numeric severity scale. UNKNOWN is intentionally *not* given a 0 score:
# missing data must never be treated as "LOW / safe".
SEVERITY = {
    LOW: 0,
    MODERATE: 1,
    HIGH: 2,
    SEVERE: 3,
    NO_TRAVEL: 4,
}

# Load thresholds (pounds). Strict greater-than comparisons are required so
# that exactly 30,000 / 40,000 lb do NOT trigger an upgrade.
LOAD_HEAVY_LB = 30_000
LOAD_VERY_HEAVY_LB = 40_000


class RiskResult(TypedDict):
    wind_risk: str
    rain_risk: str
    snow_risk: str
    base_risk: str
    load_adjusted_risk: str
    final_risk: str
    no_travel: bool
    risk_score: int
    risk_reasons: List[str]


# ---------------------------------------------------------------------------
# Individual hazard classifiers
# ---------------------------------------------------------------------------
def classify_wind(wind_mph: float) -> str:
    """Classify wind speed (mph).

    LOW       : < 25
    MODERATE  : 25 .. < 35      (25 and 34.9 -> MODERATE)
    HIGH      : 35 .. < 45      (35 and 44.9 -> HIGH)
    SEVERE    : 45 .. < 55      (45 and 54.9 -> SEVERE)
    NO_TRAVEL : >= 55
    """
    if wind_mph < 25:
        return LOW
    if wind_mph < 35:
        return MODERATE
    if wind_mph < 45:
        return HIGH
    if wind_mph < 55:
        return SEVERE
    return NO_TRAVEL


def classify_rain(rain_in_hr: float) -> str:
    """Classify rain intensity (inches/hour).

    LOW       : < 0.10
    MODERATE  : 0.10 .. 0.25        (inclusive on both ends)
    HIGH      : > 0.25 .. 0.50
    SEVERE    : > 0.50 .. 1.00
    NO_TRAVEL : > 1.00
    """
    if rain_in_hr < 0.10:
        return LOW
    if rain_in_hr <= 0.25:
        return MODERATE
    if rain_in_hr <= 0.50:
        return HIGH
    if rain_in_hr <= 1.00:
        return SEVERE
    return NO_TRAVEL


def classify_snow(snow_in_hr: float) -> str:
    """Classify snow intensity (inches/hour).

    LOW       : < 0.5
    MODERATE  : 0.5 .. 1.0          (inclusive on both ends)
    HIGH      : > 1.0 .. 2.0
    SEVERE    : > 2.0 .. 3.0
    NO_TRAVEL : > 3.0
    """
    if snow_in_hr < 0.5:
        return LOW
    if snow_in_hr <= 1.0:
        return MODERATE
    if snow_in_hr <= 2.0:
        return HIGH
    if snow_in_hr <= 3.0:
        return SEVERE
    return NO_TRAVEL


def _max_risk(*levels: str) -> str:
    """Return the highest-severity level among the given risk levels."""
    return max(levels, key=lambda lvl: SEVERITY[lvl])


# ---------------------------------------------------------------------------
# Main engine
# ---------------------------------------------------------------------------
def calculate_checkpoint_risk(
    wind_mph: Optional[float],
    rain_in_hr: Optional[float],
    snow_in_hr: Optional[float],
    load_weight_lb: float,
) -> RiskResult:
    """Calculate the final risk classification for a single checkpoint.

    Weather values must already be normalized to:
      * wind : mph
      * rain : inches/hour
      * snow : inches/hour

    ``load_weight_lb`` must be in pounds.

    If any required weather value is ``None`` the checkpoint is classified as
    ``UNKNOWN`` (never silently downgraded to LOW).
    """
    if wind_mph is None or rain_in_hr is None or snow_in_hr is None:
        return RiskResult(
            wind_risk=UNKNOWN,
            rain_risk=UNKNOWN,
            snow_risk=UNKNOWN,
            base_risk=UNKNOWN,
            load_adjusted_risk=UNKNOWN,
            final_risk=UNKNOWN,
            no_travel=False,
            risk_score=-1,
            risk_reasons=["Weather data unavailable for this checkpoint."],
        )

    reasons: List[str] = []

    wind_risk = classify_wind(wind_mph)
    rain_risk = classify_rain(rain_in_hr)
    snow_risk = classify_snow(snow_in_hr)

    reasons.append(f"Wind {wind_mph:.1f} mph -> {wind_risk}")
    reasons.append(f"Rain {rain_in_hr:.2f} in/hr -> {rain_risk}")
    reasons.append(f"Snow {snow_in_hr:.2f} in/hr -> {snow_risk}")

    # Step 2: base risk is the single worst hazard (never averaged).
    base_risk = _max_risk(wind_risk, rain_risk, snow_risk)

    # Step 3: apply load-based wind upgrades. These are driven by the WIND
    # band specifically, per the rules.
    adjusted_wind = wind_risk

    # RULE 1: wind >= 55 mph -> NO_TRAVEL for every truck (already captured by
    # classify_wind, kept explicit for traceability).
    if wind_risk == NO_TRAVEL:
        reasons.append("Wind >= 55 mph: NO TRAVEL for all trucks regardless of load.")

    # RULE 2: wind in the SEVERE band (45..54 mph) AND load > 30,000 lb -> NO_TRAVEL.
    elif wind_risk == SEVERE and load_weight_lb > LOAD_HEAVY_LB:
        adjusted_wind = NO_TRAVEL
        reasons.append(
            f"Load {load_weight_lb:,.0f} lb > {LOAD_HEAVY_LB:,} lb with severe wind "
            f"(45-54 mph): upgraded to NO TRAVEL."
        )

    # RULE 3: wind in the HIGH band (35..44 mph) AND load > 40,000 lb -> SEVERE.
    elif wind_risk == HIGH and load_weight_lb > LOAD_VERY_HEAVY_LB:
        adjusted_wind = SEVERE
        reasons.append(
            f"Load {load_weight_lb:,.0f} lb > {LOAD_VERY_HEAVY_LB:,} lb with high wind "
            f"(35-44 mph): upgraded to SEVERE."
        )

    # The load-adjusted risk is the worst of the base risk and the upgraded
    # wind risk (rain / snow are never downgraded).
    load_adjusted_risk = _max_risk(base_risk, adjusted_wind)
    final_risk = load_adjusted_risk

    return RiskResult(
        wind_risk=wind_risk,
        rain_risk=rain_risk,
        snow_risk=snow_risk,
        base_risk=base_risk,
        load_adjusted_risk=load_adjusted_risk,
        final_risk=final_risk,
        no_travel=final_risk == NO_TRAVEL,
        risk_score=SEVERITY[final_risk],
        risk_reasons=reasons,
    )
