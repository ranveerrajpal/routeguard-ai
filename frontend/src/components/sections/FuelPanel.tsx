import { useMemo, useState } from "react";
import { Fuel, Calculator, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { Poi } from "../../lib/poiTypes";
import PoiList from "../services/PoiList";
import { Input, Label } from "../ui";

interface Props {
  pois: Poi[];
  loading: boolean;
  error: string | null;
  disclaimer: string;
  radiusM: number;
  selectedPoiId: string | null;
  remainingMi: number;
  onSelect: (id: string) => void;
  onNavigate: (poi: Poi) => void;
  onToggleSave: (poi: Poi) => void;
  isSaved: (id: string) => boolean;
  onExpandRadius: () => void;
  onRetry?: () => void;
}

export default function FuelPanel(props: Props) {
  const [pct, setPct] = useState("50");
  const [tank, setTank] = useState("200");
  const [mpg, setMpg] = useState("6.5");

  const plan = useMemo(() => {
    const p = parseFloat(pct);
    const t = parseFloat(tank);
    const m = parseFloat(mpg);
    if ([p, t, m].some((n) => isNaN(n) || n < 0)) return null;
    const gallons = (t * p) / 100;
    const rangeMi = gallons * m;
    const sufficient = rangeMi >= props.remainingMi;
    return { gallons, rangeMi, sufficient };
  }, [pct, tank, mpg, props.remainingMi]);

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-white p-3 shadow-card">
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
          <Calculator className="h-3.5 w-3.5" /> Fuel range planner
        </h3>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <Label htmlFor="pct">Fuel %</Label>
            <Input id="pct" type="number" min="0" max="100" value={pct} onChange={(e) => setPct(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="tank">Tank (gal)</Label>
            <Input id="tank" type="number" min="0" value={tank} onChange={(e) => setTank(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="mpg">MPG</Label>
            <Input id="mpg" type="number" min="0" step="0.1" value={mpg} onChange={(e) => setMpg(e.target.value)} />
          </div>
        </div>

        {plan && (
          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="text-slate-500">Estimated range</span>
              <span className="font-bold text-navy">{plan.rangeMi.toFixed(0)} mi</span>
            </div>
            <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
              <span>{plan.gallons.toFixed(0)} gal onboard</span>
              <span>{props.remainingMi.toFixed(0)} mi remaining</span>
            </div>
            {plan.sufficient ? (
              <div className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-xs font-medium text-green-800">
                <CheckCircle2 className="h-4 w-4" /> Estimated range covers your remaining journey.
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                <AlertTriangle className="h-4 w-4" /> Estimated range is short by{" "}
                {(props.remainingMi - plan.rangeMi).toFixed(0)} mi — refuel below.
              </div>
            )}
            <p className="px-1 text-[10px] leading-snug text-slate-400">
              Estimated range is based on your inputs only and is not a measurement.
              Diesel availability shown below reflects OpenStreetMap tags, not live stock.
            </p>
          </div>
        )}
      </div>

      <h3 className="flex items-center gap-1.5 px-0.5 text-xs font-bold uppercase tracking-wide text-slate-500">
        <Fuel className="h-3.5 w-3.5" /> Diesel stations
      </h3>
      <PoiList {...props} emptyText="No fuel stations found nearby." />
    </div>
  );
}
