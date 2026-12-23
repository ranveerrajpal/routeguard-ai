import { Wind, CloudRain, Snowflake } from "lucide-react";
import type { Checkpoint } from "../../lib/types";
import { RISK_BADGE, RISK_COLORS, RISK_LABELS } from "../../lib/risk";
import { weatherIcon } from "../../lib/weatherIcons";

function relTime(seconds: number): string {
  if (seconds < 60) return "now";
  const m = Math.round(seconds / 60);
  if (m < 60) return `+${m} min`;
  const h = Math.floor(m / 60);
  return `+${h}h ${(m % 60).toString().padStart(2, "0")}m`;
}

export default function WeatherTimeline({
  checkpoints,
  alongMi,
  totalMi,
  totalDurationS,
}: {
  checkpoints: Checkpoint[];
  alongMi: number;
  totalMi: number;
  totalDurationS: number;
}) {
  const items = checkpoints.slice(0, 8);
  if (!items.length) {
    return (
      <div className="p-4 text-center text-xs text-slate-400">
        No upcoming weather checkpoints remaining — you're near your destination.
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="absolute bottom-2 left-[22px] top-2 w-px bg-slate-200" />
      <ul className="space-y-1">
        {items.map((cp) => {
          const distAhead = Math.max(0, cp.distance_from_origin_mi - alongMi);
          const tSec =
            totalMi > 0 ? (distAhead / totalMi) * totalDurationS : 0;
          const w = cp.weather;
          const Icon = weatherIcon(w.available ? w.weather_code : null);
          return (
            <li key={cp.index} className="relative flex items-center gap-3 py-1.5">
              <span
                className="z-10 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full ring-2 ring-white"
                style={{ background: RISK_COLORS[cp.final_risk] }}
              />
              <div className="flex-1 rounded-lg border border-slate-100 bg-white px-3 py-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-slate-500" />
                    <span className="text-xs font-bold text-navy">
                      {relTime(tSec)}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      · {distAhead.toFixed(0)} mi
                    </span>
                  </div>
                  <span
                    className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${RISK_BADGE[cp.final_risk]}`}
                  >
                    {RISK_LABELS[cp.final_risk]}
                  </span>
                </div>
                {w.available ? (
                  <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1">
                      <Wind className="h-3 w-3" />
                      {w.wind_mph?.toFixed(0)} mph
                    </span>
                    <span className="flex items-center gap-1">
                      <CloudRain className="h-3 w-3" />
                      {w.rain_in_hr?.toFixed(2)}"
                    </span>
                    <span className="flex items-center gap-1">
                      <Snowflake className="h-3 w-3" />
                      {w.snow_in_hr?.toFixed(2)}"
                    </span>
                    {w.temperature_f != null && (
                      <span className="ml-auto">{w.temperature_f.toFixed(0)}°F</span>
                    )}
                  </div>
                ) : (
                  <div className="mt-1 text-[11px] text-amber-600">
                    Weather data unavailable — treat as unknown.
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
