import { useMemo, useState } from "react";
import { BedDouble, SquareParking, Lightbulb } from "lucide-react";
import type { Poi } from "../../lib/poiTypes";
import PoiList from "../services/PoiList";

interface Props {
  pois: Poi[];
  loading: boolean;
  error: string | null;
  disclaimer: string;
  radiusM: number;
  selectedPoiId: string | null;
  remainingMi: number;
  adverseAhead: boolean;
  onSelect: (id: string) => void;
  onNavigate: (poi: Poi) => void;
  onToggleSave: (poi: Poi) => void;
  isSaved: (id: string) => boolean;
  onExpandRadius: () => void;
  onRetry?: () => void;
}

type Filter = "all" | "truck_parking" | "accommodation";

export default function RestStopsPanel(props: Props) {
  const [filter, setFilter] = useState<Filter>("all");

  const parking = props.pois.filter((p) => p.category === "truck_parking");
  const nearestParking = parking[0];

  const recs = useMemo(() => {
    const out: string[] = [];
    if (props.adverseAhead)
      out.push(
        "Adverse weather is expected along the upcoming route. Consider taking a break at a suitable parking facility until conditions improve."
      );
    if (props.remainingMi > 250)
      out.push(
        `You have a long journey remaining (about ${props.remainingMi.toFixed(
          0
        )} mi). Consider planning a rest stop before continuing.`
      );
    if (nearestParking)
      out.push(
        `A truck parking facility (${nearestParking.name}) is available approximately ${(
          nearestParking.distance_m / 1609.344
        ).toFixed(1)} mi away.`
      );
    return out;
  }, [props.adverseAhead, props.remainingMi, nearestParking]);

  const shown = props.pois.filter((p) => filter === "all" || p.category === filter);

  return (
    <div className="space-y-3">
      {recs.length > 0 && (
        <div className="rounded-2xl bg-navy p-3 text-white shadow-card">
          <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-white/70">
            <Lightbulb className="h-3.5 w-3.5" /> Rest recommendations
          </h3>
          <ul className="space-y-1.5 text-xs leading-relaxed">
            {recs.map((r, i) => (
              <li key={i} className="flex gap-1.5">
                <span className="text-white/50">•</span>
                {r}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[10px] text-white/50">
            Safety guidance only — always follow applicable driving-hour and rest regulations.
          </p>
        </div>
      )}

      <div className="flex gap-1">
        {([
          ["all", "All"],
          ["truck_parking", "Parking"],
          ["accommodation", "Hotels / Motels"],
        ] as [Filter, string][]).map(([f, label]) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              filter === f ? "bg-navy text-white" : "bg-white text-slate-500 hover:bg-slate-100"
            }`}
          >
            {f === "truck_parking" ? (
              <SquareParking className="h-3 w-3" />
            ) : f === "accommodation" ? (
              <BedDouble className="h-3 w-3" />
            ) : null}
            {label}
          </button>
        ))}
      </div>

      <PoiList
        {...props}
        pois={shown}
        emptyText="No parking or accommodation found nearby. Try expanding the radius."
      />
    </div>
  );
}
