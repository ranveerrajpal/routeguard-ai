import { useEffect, useRef, useState } from "react";
import type { Checkpoint, RiskLevel } from "../lib/types";
import { RISK_ORDER } from "../lib/risk";

export interface WeatherAlertData {
  checkpointIndex: number;
  risk: RiskLevel;
  distanceMi: number;
  tSec: number;
  checkpoint: Checkpoint;
}

const severity = (r: RiskLevel) => RISK_ORDER.indexOf(r);
const HIGH = severity("HIGH");
const TRIGGER_MI = 60; // start warning when a hazard is within 60 miles

/**
 * Surface the nearest hazardous upcoming checkpoint as an alert, with
 * deduplication: the same checkpoint is not re-alerted unless its risk
 * escalates. Only active while navigating.
 */
export function useWeatherAlerts(
  upcoming: Checkpoint[],
  alongMi: number,
  totalMi: number,
  totalDurationS: number,
  active: boolean
) {
  const [alert, setAlert] = useState<WeatherAlertData | null>(null);
  const shown = useRef<Map<number, RiskLevel>>(new Map());

  useEffect(() => {
    if (!active) return;
    const hazard = upcoming.find((cp) => {
      const d = cp.distance_from_origin_mi - alongMi;
      return severity(cp.final_risk) >= HIGH && d > -1 && d <= TRIGGER_MI;
    });
    if (!hazard) return;
    const prev = shown.current.get(hazard.index);
    if (prev && severity(prev) >= severity(hazard.final_risk)) return; // dedup
    shown.current.set(hazard.index, hazard.final_risk);
    const dist = hazard.distance_from_origin_mi - alongMi;
    setAlert({
      checkpointIndex: hazard.index,
      risk: hazard.final_risk,
      distanceMi: dist,
      tSec: totalMi > 0 ? (dist / totalMi) * totalDurationS : 0,
      checkpoint: hazard,
    });
  }, [upcoming, alongMi, active, totalMi, totalDurationS]);

  // Reset history when navigation stops.
  useEffect(() => {
    if (!active) {
      shown.current.clear();
      setAlert(null);
    }
  }, [active]);

  return { alert, dismiss: () => setAlert(null) };
}
