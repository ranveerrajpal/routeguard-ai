import { useState } from "react";
import {
  Wrench,
  CircleDot,
  Cog,
  BatteryCharging,
  Zap,
  Fuel,
  Thermometer,
  Disc3,
  Truck,
  HelpCircle,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Poi } from "../../lib/poiTypes";
import PoiList from "../services/PoiList";

interface Props {
  pois: Poi[];
  loading: boolean;
  error: string | null;
  disclaimer: string;
  radiusM: number;
  selectedPoiId: string | null;
  onSelect: (id: string) => void;
  onNavigate: (poi: Poi) => void;
  onToggleSave: (poi: Poi) => void;
  isSaved: (id: string) => boolean;
  onExpandRadius: () => void;
  onRetry?: () => void;
}

interface Problem {
  id: string;
  label: string;
  icon: LucideIcon;
  match: (p: Poi) => boolean;
  note?: string;
}

const anyRepair = (p: Poi) => p.subtype.includes("repair") || p.subtype.includes("mechanic") || p.subtype.includes("parts");
const isTyre = (p: Poi) => p.subtype.toLowerCase().includes("tyre");
const isFuel = (p: Poi) => p.category === "fuel";

const PROBLEMS: Problem[] = [
  { id: "tyre", label: "Flat tyre", icon: CircleDot, match: (p) => isTyre(p) || anyRepair(p) },
  { id: "engine", label: "Engine breakdown", icon: Cog, match: anyRepair },
  { id: "battery", label: "Battery problem", icon: BatteryCharging, match: anyRepair, note: "OSM rarely tags battery specialists — showing general mechanics." },
  { id: "electrical", label: "Electrical issue", icon: Zap, match: anyRepair, note: "Showing general mechanics; verify electrical service by phone." },
  { id: "fuel", label: "Fuel problem", icon: Fuel, match: (p) => isFuel(p) || anyRepair(p) },
  { id: "overheat", label: "Overheating", icon: Thermometer, match: anyRepair },
  { id: "brake", label: "Brake issue", icon: Disc3, match: anyRepair },
  { id: "recovery", label: "Vehicle recovery", icon: Truck, match: anyRepair, note: "Towing is not finely tagged in OSM — contact a mechanic who may offer recovery." },
  { id: "other", label: "Other / general", icon: HelpCircle, match: () => true },
];

export default function RoadsidePanel(props: Props) {
  const [problem, setProblem] = useState<Problem | null>(null);

  const shown = problem ? props.pois.filter(problem.match) : props.pois;

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-white p-3 shadow-card">
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
          <Wrench className="h-3.5 w-3.5" /> What's the problem?
        </h3>
        <div className="grid grid-cols-3 gap-1.5">
          {PROBLEMS.map((pr) => {
            const on = problem?.id === pr.id;
            const Icon = pr.icon;
            return (
              <button
                key={pr.id}
                onClick={() => setProblem(on ? null : pr)}
                className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-[10px] font-semibold transition-colors ${
                  on ? "border-navy bg-navy text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="text-center leading-tight">{pr.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {problem && (
        <div className="flex items-center justify-between rounded-lg bg-navy/5 px-3 py-2 text-xs">
          <span className="font-semibold text-navy">
            Suitable providers for: {problem.label}
          </span>
          <button onClick={() => setProblem(null)} className="text-slate-400 hover:text-slate-600">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {problem?.note && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">{problem.note}</p>
      )}

      <PoiList
        {...props}
        pois={shown}
        emptyText="No repair or assistance providers found nearby. Expand the radius to search wider."
      />
    </div>
  );
}
