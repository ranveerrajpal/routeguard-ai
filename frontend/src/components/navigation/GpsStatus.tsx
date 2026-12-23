import { Satellite, FlaskConical, MapPin, AlertTriangle } from "lucide-react";
import type { AccuracyTier } from "../../utils/locationSmoothing";

export type PositionSource = "gps" | "simulated" | "manual";

const TIER_LABEL: Record<AccuracyTier, string> = {
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
};

export default function GpsStatus({
  source,
  accuracyM,
  tier,
  stale,
  speedEstimated,
}: {
  source: PositionSource;
  accuracyM?: number | null;
  tier?: AccuracyTier;
  stale?: boolean;
  speedEstimated?: boolean;
}) {
  if (source === "simulated") {
    return (
      <Pill color="amber">
        <FlaskConical className="h-3.5 w-3.5" />
        <span className="font-bold">SIMULATED</span>
        <span className="opacity-70">demo drive</span>
      </Pill>
    );
  }
  if (source === "manual") {
    return (
      <Pill color="slate">
        <MapPin className="h-3.5 w-3.5" />
        <span className="font-bold">MANUAL</span>
      </Pill>
    );
  }
  if (stale) {
    return (
      <Pill color="red">
        <AlertTriangle className="h-3.5 w-3.5" />
        <span className="font-bold">GPS LOST</span>
        <span className="opacity-80">showing last position</span>
      </Pill>
    );
  }
  return (
    <Pill color="green">
      <Satellite className="h-3.5 w-3.5" />
      <span className="font-bold">LIVE GPS</span>
      {accuracyM != null && (
        <span className="opacity-80">
          ±{Math.round(accuracyM)} m{tier ? ` · ${TIER_LABEL[tier]}` : ""}
          {speedEstimated ? " · est. speed" : ""}
        </span>
      )}
    </Pill>
  );
}

function Pill({
  color,
  children,
}: {
  color: "green" | "amber" | "red" | "slate";
  children: React.ReactNode;
}) {
  const map = {
    green: "bg-green-50 text-green-700 border-green-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    red: "bg-red-50 text-red-700 border-red-200",
    slate: "bg-slate-100 text-slate-600 border-slate-200",
  };
  const dot = {
    green: "bg-green-500",
    amber: "bg-amber-500",
    red: "bg-red-500",
    slate: "bg-slate-400",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${map[color]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot[color]} ${color === "green" ? "animate-pulse" : ""}`} />
      {children}
    </span>
  );
}
