import { Truck, CloudSun, Navigation2 } from "lucide-react";
import GpsStatus, { type PositionSource } from "../navigation/GpsStatus";
import type { AccuracyTier } from "../../utils/locationSmoothing";
import type { RiskLevel } from "../../lib/types";
import { RISK_BADGE, RISK_LABELS } from "../../lib/risk";

export default function NavigationHeader({
  tripStatus,
  source,
  accuracyM,
  tier,
  stale,
  speedEstimated,
  corridorRisk,
}: {
  tripStatus: string;
  source: PositionSource;
  accuracyM?: number | null;
  tier?: AccuracyTier;
  stale?: boolean;
  speedEstimated?: boolean;
  corridorRisk?: RiskLevel | null;
}) {
  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-[500] flex items-center justify-between gap-3 p-3 pt-[calc(0.75rem_+_env(safe-area-inset-top))]">
      <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl bg-white/95 px-3 py-2 shadow-card backdrop-blur">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy text-white">
          <Truck className="h-4 w-4" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-bold text-navy">RouteGuard AI</div>
          <div className="flex items-center gap-1 text-[10px] font-medium text-slate-400">
            <Navigation2 className="h-2.5 w-2.5" /> {tripStatus}
          </div>
        </div>
      </div>

      <div className="pointer-events-auto flex items-center gap-2 rounded-2xl bg-white/95 px-3 py-2 shadow-card backdrop-blur">
        <GpsStatus
          source={source}
          accuracyM={accuracyM}
          tier={tier}
          stale={stale}
          speedEstimated={speedEstimated}
        />
        {corridorRisk && (
          <span className="hidden items-center gap-1 sm:inline-flex">
            <CloudSun className="h-3.5 w-3.5 text-slate-400" />
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${RISK_BADGE[corridorRisk]}`}
            >
              {RISK_LABELS[corridorRisk]}
            </span>
          </span>
        )}
      </div>
    </header>
  );
}
