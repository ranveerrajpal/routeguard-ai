import { useMemo } from "react";
import { Clock } from "lucide-react";
import type { Route } from "../../lib/types";
import { RISK_BADGE, RISK_LABELS, RISK_ORDER } from "../../lib/risk";

const QUICK = [
  { label: "NOW", h: 0 },
  { label: "+1h", h: 1 },
  { label: "+2h", h: 2 },
  { label: "+4h", h: 4 },
  { label: "+8h", h: 8 },
  { label: "+12h", h: 12 },
  { label: "+24h", h: 24 },
  { label: "+48h", h: 48 },
];

export default function WeatherForecastSlider({
  route,
  departureIso,
  horizon,
  hourOffset,
  onChange,
}: {
  route: Route;
  departureIso: string;
  horizon: number;
  hourOffset: number;
  onChange: (h: number) => void;
}) {
  const corridor = useMemo(() => {
    let worst = 0;
    let anyAvailable = false;
    for (const cp of route.checkpoints) {
      const e = cp.forecast_matrix?.[hourOffset];
      if (!e) continue;
      if (e.available) anyAvailable = true;
      const idx = RISK_ORDER.indexOf(e.final_risk);
      if (idx > worst) worst = idx;
    }
    return { worst: RISK_ORDER[worst], anyAvailable };
  }, [route, hourOffset]);

  const forecastTime = new Date(
    new Date(departureIso).getTime() + hourOffset * 3600 * 1000
  ).toLocaleString(undefined, {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="rounded-2xl bg-white/95 p-3 shadow-card backdrop-blur">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
          <Clock className="h-3.5 w-3.5" /> Forecast
          <span className="font-semibold text-navy">
            {hourOffset === 0 ? "Now" : `+${hourOffset}h`} · {forecastTime}
          </span>
        </span>
        {corridor.anyAvailable ? (
          <span
            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${RISK_BADGE[corridor.worst]}`}
          >
            Peak: {RISK_LABELS[corridor.worst]}
          </span>
        ) : (
          <span className="text-[11px] text-amber-600">Outside forecast window</span>
        )}
      </div>

      <input
        type="range"
        className="risk-slider w-full"
        min={0}
        max={horizon}
        step={1}
        value={hourOffset}
        onChange={(e) => onChange(parseInt(e.target.value))}
      />

      <div className="mt-2 flex flex-wrap gap-1">
        {QUICK.filter((q) => q.h <= horizon).map((q) => (
          <button
            key={q.h}
            onClick={() => onChange(q.h)}
            className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
              hourOffset === q.h
                ? "bg-navy text-white"
                : "bg-slate-100 text-slate-500 hover:bg-slate-200"
            }`}
          >
            {q.label}
          </button>
        ))}
      </div>
    </div>
  );
}
