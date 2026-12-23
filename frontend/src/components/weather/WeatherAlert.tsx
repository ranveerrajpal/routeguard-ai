import { motion, AnimatePresence } from "framer-motion";
import { X, Wind, CloudRain, Snowflake, TriangleAlert } from "lucide-react";
import type { WeatherAlertData } from "../../hooks/useWeatherAlerts";
import { RISK_LABELS } from "../../lib/risk";
import type { RiskLevel } from "../../lib/types";

const HEADLINE: Record<string, string> = {
  HIGH: "High weather risk ahead",
  SEVERE: "Severe weather ahead",
  NO_TRAVEL: "No-travel conditions ahead",
};
const ACTION: Record<string, string> = {
  HIGH: "Reduce speed and secure your load. Review this when safely stopped.",
  SEVERE: "Consider slowing down or finding a safe place to stop.",
  NO_TRAVEL:
    "Conditions exceed the no-travel threshold. Plan to stop somewhere safe and reassess your route.",
};
const TONE: Record<string, string> = {
  HIGH: "border-orange-300 bg-orange-50",
  SEVERE: "border-red-300 bg-red-50",
  NO_TRAVEL: "border-red-900 bg-red-950 text-red-50",
};

function relTime(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 1) return "now";
  if (m < 60) return `~${m} min`;
  return `~${Math.floor(m / 60)}h ${(m % 60).toString().padStart(2, "0")}m`;
}

export default function WeatherAlert({
  alert,
  onDismiss,
}: {
  alert: WeatherAlertData | null;
  onDismiss: () => void;
}) {
  return (
    <AnimatePresence>
      {alert && (
        <motion.div
          key={alert.checkpointIndex + alert.risk}
          initial={{ opacity: 0, y: -16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -16, scale: 0.96 }}
          className={`rounded-2xl border px-4 py-3 shadow-xl ${TONE[alert.risk] || "border-slate-300 bg-white"}`}
        >
          <div className="flex items-start gap-3">
            <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold">
                  {HEADLINE[alert.risk] || `${RISK_LABELS[alert.risk as RiskLevel]} ahead`}
                </span>
                <button onClick={onDismiss} className="rounded p-0.5 opacity-70 hover:opacity-100">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-0.5 text-xs opacity-90">
                Expected in {alert.distanceMi.toFixed(0)} mi ({relTime(alert.tSec)}).
              </p>
              {alert.checkpoint.weather.available && (
                <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] opacity-90">
                  <span className="flex items-center gap-1">
                    <Wind className="h-3 w-3" />
                    {alert.checkpoint.weather.wind_mph?.toFixed(0)} mph
                  </span>
                  <span className="flex items-center gap-1">
                    <CloudRain className="h-3 w-3" />
                    {alert.checkpoint.weather.rain_in_hr?.toFixed(2)} in/hr
                  </span>
                  <span className="flex items-center gap-1">
                    <Snowflake className="h-3 w-3" />
                    {alert.checkpoint.weather.snow_in_hr?.toFixed(2)} in/hr
                  </span>
                </div>
              )}
              <p className="mt-1.5 text-[11px] font-medium">{ACTION[alert.risk]}</p>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
