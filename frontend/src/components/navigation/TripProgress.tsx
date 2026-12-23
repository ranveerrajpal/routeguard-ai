import { Clock, Flag, Route as RouteIcon } from "lucide-react";
import { RISK_BADGE, RISK_LABELS } from "../../lib/risk";
import type { RiskLevel } from "../../lib/types";
import type { RouteProgress } from "../../hooks/useRouteProgress";

function etaLabel(ms: number | null): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}
function durLabel(s: number | null): string {
  if (s == null) return "—";
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

export default function TripProgress({
  progress,
  routeRisk,
  speedMph,
}: {
  progress: RouteProgress;
  routeRisk: RiskLevel;
  speedMph: number;
}) {
  return (
    <div className="rounded-2xl bg-white/95 p-4 shadow-card backdrop-blur">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
          <RouteIcon className="h-3.5 w-3.5" /> Trip progress
        </span>
        <span
          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${RISK_BADGE[routeRisk]}`}
        >
          Route: {RISK_LABELS[routeRisk]}
        </span>
      </div>

      <div className="mb-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-navy transition-[width] duration-500 ease-out"
          style={{ width: `${progress.percent}%` }}
        />
      </div>
      <div className="mb-3 text-right text-[11px] font-semibold text-slate-500">
        {progress.percent.toFixed(0)}% complete
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <Metric label="Traveled" value={`${progress.distanceAlongMi.toFixed(0)} mi`} />
        <Metric label="Remaining" value={`${progress.distanceRemainingMi.toFixed(0)} mi`} />
        <Metric label="Speed" value={`${speedMph} mph`} />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 text-center">
        <Metric
          label="ETA"
          value={etaLabel(progress.etaMs)}
          icon={<Flag className="h-3 w-3" />}
        />
        <Metric
          label="Time left"
          value={durLabel(progress.remainingDurationS)}
          icon={<Clock className="h-3 w-3" />}
        />
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon?: React.ReactNode;
}) {
  return (
    <div>
      <div className="text-sm font-bold text-navy">{value}</div>
      <div className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wide text-slate-400">
        {icon}
        {label}
      </div>
    </div>
  );
}
