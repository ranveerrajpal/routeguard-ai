import { Navigation, PencilLine } from "lucide-react";
import type { AnalysisResult } from "../../lib/types";
import RouteComparisonCard from "../RouteComparisonCard";
import RecommendationPanel from "../RecommendationPanel";
import { Button } from "../ui";

export default function RouteSelector({
  result,
  selectedRouteId,
  onSelect,
  onStart,
  onNewTrip,
}: {
  result: AnalysisResult;
  selectedRouteId: string;
  onSelect: (id: string) => void;
  onStart: () => void;
  onNewTrip: () => void;
}) {
  const ordered = [...result.routes].sort((a, b) => a.rank - b.rank);
  return (
    <div className="space-y-3">
      {/* From → To summary with a quick way to change locations */}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5">
        <div className="min-w-0 text-xs">
          <div className="flex items-center gap-1.5 truncate">
            <span className="h-2 w-2 shrink-0 rounded-full bg-blue-500" />
            <span className="truncate text-slate-600">{result.origin.label.split(",")[0]}</span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 truncate">
            <span className="h-2 w-2 shrink-0 rounded-full bg-sky-400" />
            <span className="truncate font-semibold text-navy">
              {result.destination.label.split(",")[0]}
            </span>
          </div>
        </div>
        <button
          onClick={onNewTrip}
          className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
        >
          <PencilLine className="h-3 w-3" /> Change
        </button>
      </div>

      <RecommendationPanel result={result} />
      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Choose your route
        </h3>
        {ordered.map((route) => (
          <RouteComparisonCard
            key={route.id}
            route={route}
            selected={route.id === selectedRouteId}
            onSelect={() => onSelect(route.id)}
          />
        ))}
      </div>
      <Button className="w-full" onClick={onStart}>
        <Navigation className="h-4 w-4" /> Start Navigation
      </Button>
    </div>
  );
}
