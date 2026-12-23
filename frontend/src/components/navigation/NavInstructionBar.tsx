import { motion } from "framer-motion";
import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  ArrowUpLeft,
  ArrowUpRight,
  Flag,
  Navigation2,
  RotateCw,
  GitMerge,
  Clock,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatDistanceShort } from "../../utils/navInstructions";

const ICONS: Record<string, LucideIcon> = {
  straight: ArrowUp,
  "slight-left": ArrowUpLeft,
  left: CornerUpLeft,
  "sharp-left": CornerUpLeft,
  "slight-right": ArrowUpRight,
  right: CornerUpRight,
  "sharp-right": CornerUpRight,
  roundabout: RotateCw,
  merge: GitMerge,
  arrive: Flag,
};

function etaLabel(ms: number | null): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function milesLabel(mi: number): string {
  if (mi >= 10) return `${Math.round(mi)} mi`;
  if (mi >= 0.1) return `${mi.toFixed(1)} mi`;
  return `${Math.round((mi * 5280) / 50) * 50} ft`;
}

export default function NavInstructionBar({
  maneuver,
  destinationLabel,
  arrived,
  distanceRemainingMi,
  etaMs,
}: {
  maneuver: { label: string; distanceM: number; type: string } | null;
  destinationLabel: string;
  arrived: boolean;
  distanceRemainingMi: number;
  etaMs: number | null;
}) {
  let banner: React.ReactNode;
  if (arrived) {
    banner = (
      <Banner icon={Flag} tone="bg-green-600">
        <div className="text-lg font-bold">You have arrived</div>
        <div className="truncate text-sm opacity-90">{destinationLabel}</div>
      </Banner>
    );
  } else if (!maneuver) {
    banner = (
      <Banner icon={Navigation2} tone="bg-navy">
        <div className="text-base font-bold">Continue along the route</div>
        <div className="truncate text-sm opacity-80">toward {destinationLabel}</div>
      </Banner>
    );
  } else {
    const Icon = ICONS[maneuver.type] || ArrowUp;
    banner = (
      <Banner icon={Icon} tone="bg-navy">
        <div className="text-sm font-semibold opacity-80">
          in {formatDistanceShort(maneuver.distanceM)}
        </div>
        <div className="text-base font-bold leading-snug">{maneuver.label}</div>
      </Banner>
    );
  }

  return (
    <div>
      {banner}
      {/* Trip-level: distance remaining + ETA, always visible while navigating */}
      <div className="mx-auto mt-1.5 flex w-fit items-center gap-2 rounded-full bg-navy/95 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg">
        <span>{milesLabel(distanceRemainingMi)} left</span>
        <span className="opacity-40">•</span>
        <span className="flex items-center gap-1 opacity-90">
          <Clock className="h-3 w-3" /> ETA {etaLabel(etaMs)}
        </span>
      </div>
    </div>
  );
}

function Banner({
  icon: Icon,
  tone,
  children,
}: {
  icon: LucideIcon;
  tone: string;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex items-center gap-3 rounded-2xl ${tone} px-4 py-3 text-white shadow-xl`}
    >
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15">
        <Icon className="h-7 w-7" />
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </motion.div>
  );
}
