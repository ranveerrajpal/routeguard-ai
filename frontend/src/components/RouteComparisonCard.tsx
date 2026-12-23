import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  Ruler,
  Flag,
  TriangleAlert,
} from "lucide-react";
import type { Route } from "../lib/types";
import { Badge, cx } from "./ui";
import { RISK_BADGE, RISK_LABELS } from "../lib/risk";
import { formatDistance, formatDuration, formatTime } from "../lib/format";

export default function RouteComparisonCard({
  route,
  selected,
  onSelect,
}: {
  route: Route;
  selected: boolean;
  onSelect: () => void;
}) {
  const s = route.statistics;
  const blocked = s.has_no_travel;

  return (
    <button
      onClick={onSelect}
      className={cx(
        "w-full rounded-2xl border bg-white p-4 text-left shadow-card transition-all active:scale-[0.99]",
        selected
          ? "border-navy ring-2 ring-sky-500/30"
          : "border-slate-200 hover:border-slate-500"
      )}
    >
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-navy">{route.name}</span>
          {route.is_recommended && !blocked && (
            <Badge className="border-green-200 bg-green-100 text-green-800">
              <CheckCircle2 className="h-3 w-3" /> Recommended
            </Badge>
          )}
          {route.is_recommended && blocked && (
            <Badge className="border-red-900 bg-red-950 text-red-50">
              <TriangleAlert className="h-3 w-3" /> Least-bad
            </Badge>
          )}
        </div>
        <span className="text-xs font-semibold text-slate-400">
          Rank #{route.rank}
        </span>
      </div>

      {blocked && (
        <div className="mb-2 flex items-center gap-1.5 rounded-md bg-red-950 px-2 py-1 text-[11px] font-semibold text-red-50">
          <AlertTriangle className="h-3.5 w-3.5" />
          Contains {s.miles_no_travel.toFixed(1)} mi of NO-TRAVEL conditions
        </div>
      )}
      {s.has_unknown && (
        <div className="mb-2 rounded-md bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800">
          Incomplete assessment: {s.miles_unknown.toFixed(1)} mi with unknown
          weather
        </div>
      )}

      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
        <Stat icon={<Ruler className="h-3 w-3" />} label="Distance">
          {formatDistance(s.total_distance_mi)}
        </Stat>
        <Stat icon={<Clock className="h-3 w-3" />} label="Duration">
          {formatDuration(s.total_duration_s)}
        </Stat>
        <Stat icon={<Flag className="h-3 w-3" />} label="ETA">
          {formatTime(route.eta)}
        </Stat>
        <Stat label="Avg risk">{s.average_risk.toFixed(2)} / 4</Stat>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
        <span
          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
            RISK_BADGE[s.max_risk]
          }`}
        >
          Peak: {RISK_LABELS[s.max_risk]}
        </span>
        <MileChip label="Severe" miles={s.miles_severe} tone="text-red-700" />
        <MileChip label="High" miles={s.miles_high} tone="text-orange-700" />
      </div>
    </button>
  );
}

function Stat({
  icon,
  label,
  children,
}: {
  icon?: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="flex items-center gap-1 text-slate-500">
        {icon}
        {label}
      </span>
      <span className="font-semibold text-slate-800">{children}</span>
    </div>
  );
}

function MileChip({
  label,
  miles,
  tone,
}: {
  label: string;
  miles: number;
  tone: string;
}) {
  return (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
      {label}:{" "}
      <span className={miles > 0 ? `font-bold ${tone}` : "text-slate-400"}>
        {miles.toFixed(1)} mi
      </span>
    </span>
  );
}
