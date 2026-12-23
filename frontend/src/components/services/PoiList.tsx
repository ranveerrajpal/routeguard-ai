import { Loader2, SearchX, Info, Maximize2, RotateCw } from "lucide-react";
import type { Poi } from "../../lib/poiTypes";
import PoiCard from "./PoiCard";

export default function PoiList({
  pois,
  loading,
  error,
  selectedPoiId,
  radiusM,
  disclaimer,
  onSelect,
  onNavigate,
  onToggleSave,
  isSaved,
  onExpandRadius,
  onRetry,
  emptyText = "No places found nearby.",
}: {
  pois: Poi[];
  loading: boolean;
  error: string | null;
  selectedPoiId: string | null;
  radiusM: number;
  disclaimer?: string;
  onSelect: (id: string) => void;
  onNavigate: (poi: Poi) => void;
  onToggleSave: (poi: Poi) => void;
  isSaved: (id: string) => boolean;
  onExpandRadius?: () => void;
  onRetry?: () => void;
  emptyText?: string;
}) {
  if (loading && pois.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin" />
        <span className="text-xs">Searching nearby…</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
        <p>
          Nearby places are temporarily unavailable. This data comes from free
          OpenStreetMap mirrors, which occasionally time out.
        </p>
        {onRetry && (
          <button
            onClick={onRetry}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-600"
          >
            <RotateCw className="h-3.5 w-3.5" /> Try again
          </button>
        )}
      </div>
    );
  }
  if (pois.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center text-slate-400">
        <SearchX className="h-7 w-7" />
        <span className="text-xs">{emptyText}</span>
        {onExpandRadius && (
          <button
            onClick={onExpandRadius}
            className="mt-1 inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            <Maximize2 className="h-3 w-3" /> Expand search radius
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-0.5 text-[11px] text-slate-400">
        <span>
          {pois.length} within {(radiusM / 1609.344).toFixed(0)} mi
        </span>
        {onExpandRadius && (
          <button onClick={onExpandRadius} className="font-semibold text-navy hover:underline">
            Expand
          </button>
        )}
      </div>
      {pois.map((p) => (
        <PoiCard
          key={p.id}
          poi={p}
          selected={p.id === selectedPoiId}
          saved={isSaved(p.id)}
          onSelect={() => onSelect(p.id)}
          onNavigate={() => onNavigate(p)}
          onToggleSave={() => onToggleSave(p)}
        />
      ))}
      {disclaimer && (
        <p className="flex items-start gap-1 px-0.5 pt-1 text-[10px] leading-snug text-slate-400">
          <Info className="mt-0.5 h-3 w-3 shrink-0" /> {disclaimer}
        </p>
      )}
    </div>
  );
}
