import {
  Navigation2,
  BedDouble,
  Fuel,
  Wrench,
  TriangleAlert,
  HeartPulse,
  Route as RouteIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Section } from "../../lib/sections";

const ITEMS: { id: Section; label: string; icon: LucideIcon }[] = [
  { id: "navigation", label: "Navigate", icon: Navigation2 },
  { id: "stops", label: "Rest & Stops", icon: BedDouble },
  { id: "fuel", label: "Fuel", icon: Fuel },
  { id: "roadside", label: "Roadside", icon: Wrench },
  { id: "reports", label: "Reports", icon: TriangleAlert },
  { id: "safety", label: "Safety", icon: HeartPulse },
  { id: "trips", label: "My Trips", icon: RouteIcon },
];

export default function SectionNav({
  active,
  onChange,
  safetyAlert,
}: {
  active: Section;
  onChange: (s: Section) => void;
  safetyAlert?: boolean;
}) {
  return (
    <div className="scroll-thin -mx-1 mb-2 flex gap-1 overflow-x-auto px-1 pb-1">
      {ITEMS.map(({ id, label, icon: Icon }) => {
        const on = active === id;
        return (
          <button
            key={id}
            onClick={() => onChange(id)}
            className={`relative flex min-w-[64px] shrink-0 flex-col items-center gap-1 rounded-lg px-2 py-1.5 text-[10px] font-semibold transition-colors ${
              on ? "bg-navy text-white" : "bg-white text-slate-500 hover:bg-slate-100"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
            {id === "safety" && safetyAlert && !on && (
              <span className="absolute right-1.5 top-1 h-2 w-2 rounded-full bg-red-500" />
            )}
          </button>
        );
      })}
    </div>
  );
}
