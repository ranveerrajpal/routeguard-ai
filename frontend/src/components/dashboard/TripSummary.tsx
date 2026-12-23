import { motion } from "framer-motion";
import { Flag, Clock, Route as RouteIcon, CloudSun, RotateCcw } from "lucide-react";
import { Button } from "../ui";
import { RISK_BADGE, RISK_LABELS } from "../../lib/risk";
import type { RiskLevel } from "../../lib/types";

export interface TripSummaryData {
  distanceMi: number;
  durationS: number;
  startedAt: number;
  endedAt: number;
  routeName: string;
  maxRisk: RiskLevel;
  hazardCheckpoints: number;
  completed: boolean;
}

function dur(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}
function time(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function TripSummary({
  data,
  onDone,
}: {
  data: TripSummaryData;
  onDone: () => void;
}) {
  const elapsed = Math.max(0, (data.endedAt - data.startedAt) / 1000);
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-slate-900 to-navy p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md rounded-2xl bg-white p-7 shadow-2xl"
      >
        <div className="mb-1 flex items-center gap-2 text-navy">
          <Flag className="h-5 w-5" />
          <h1 className="text-lg font-bold">
            {data.completed ? "Trip complete" : "Trip ended"}
          </h1>
        </div>
        <p className="mb-5 text-sm text-slate-500">{data.routeName}</p>

        <div className="grid grid-cols-2 gap-3">
          <Stat icon={<RouteIcon className="h-4 w-4" />} label="Distance" value={`${data.distanceMi.toFixed(0)} mi`} />
          <Stat icon={<Clock className="h-4 w-4" />} label="Elapsed (actual)" value={dur(elapsed)} />
          <Stat icon={<Clock className="h-4 w-4" />} label="Est. drive time" value={dur(data.durationS)} />
          <Stat
            icon={<CloudSun className="h-4 w-4" />}
            label="Peak weather risk"
            value={
              <span className={`rounded-full border px-2 py-0.5 text-xs ${RISK_BADGE[data.maxRisk]}`}>
                {RISK_LABELS[data.maxRisk]}
              </span>
            }
          />
        </div>

        <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
          <div className="flex justify-between">
            <span>Started</span>
            <span className="font-semibold">{time(data.startedAt)}</span>
          </div>
          <div className="flex justify-between">
            <span>Ended</span>
            <span className="font-semibold">{time(data.endedAt)}</span>
          </div>
          <div className="mt-1 flex justify-between border-t border-slate-200 pt-1">
            <span>Hazard checkpoints on route</span>
            <span className="font-semibold">{data.hazardCheckpoints}</span>
          </div>
        </div>

        <Button className="mt-5 w-full" onClick={onDone}>
          <RotateCcw className="h-4 w-4" /> Plan another trip
        </Button>
      </motion.div>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-slate-100 p-3">
      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
        {icon}
        {label}
      </div>
      <div className="text-base font-bold text-navy">{value}</div>
    </div>
  );
}
