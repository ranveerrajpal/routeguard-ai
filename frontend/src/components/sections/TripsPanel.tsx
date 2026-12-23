import { Bookmark, Navigation, Trash2, Route as RouteIcon, Phone } from "lucide-react";
import type { SavedStop } from "../../hooks/useSavedStops";
import type { TripRecord } from "../../hooks/useTripHistory";
import { RISK_BADGE, RISK_LABELS } from "../../lib/risk";

function dur(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

export default function TripsPanel({
  stops,
  trips,
  onNavigateStop,
  onRemoveStop,
}: {
  stops: SavedStop[];
  trips: TripRecord[];
  onNavigateStop: (s: SavedStop) => void;
  onRemoveStop: (id: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h3 className="mb-2 flex items-center gap-1.5 px-0.5 text-xs font-bold uppercase tracking-wide text-slate-500">
          <Bookmark className="h-3.5 w-3.5" /> Saved stops ({stops.length})
        </h3>
        {stops.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">
            No saved stops yet. Add fuel, parking or repair stops from their sections.
          </p>
        ) : (
          <div className="space-y-2">
            {stops.map((s) => (
              <div key={s.id} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-navy">{s.name}</div>
                  <div className="text-[11px] text-slate-500">{s.subtype}</div>
                </div>
                {s.phone && (
                  <a href={`tel:${s.phone}`} className="rounded-md bg-green-600 p-1.5 text-white" title="Call">
                    <Phone className="h-3.5 w-3.5" />
                  </a>
                )}
                <button onClick={() => onNavigateStop(s)} className="rounded-md bg-navy p-1.5 text-white" title="Navigate">
                  <Navigation className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => onRemoveStop(s.id)}
                  className="rounded-md border border-slate-200 p-1.5 text-slate-400 hover:bg-slate-50"
                  title="Remove"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h3 className="mb-2 flex items-center gap-1.5 px-0.5 text-xs font-bold uppercase tracking-wide text-slate-500">
          <RouteIcon className="h-3.5 w-3.5" /> Trip history ({trips.length})
        </h3>
        {trips.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">
            Completed trips will appear here.
          </p>
        ) : (
          <div className="space-y-2">
            {trips.map((t) => (
              <div key={t.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-navy">{t.routeName}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${RISK_BADGE[t.maxRisk]}`}>
                    {RISK_LABELS[t.maxRisk]}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-500">
                  <span>{t.distanceMi.toFixed(0)} mi</span>
                  <span>{dur(t.durationS)} est.</span>
                  <span>{new Date(t.endedAt).toLocaleDateString()}</span>
                  <span className={t.completed ? "text-green-600" : "text-amber-600"}>
                    {t.completed ? "Completed" : "Ended early"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
