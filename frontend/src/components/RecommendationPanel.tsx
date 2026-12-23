import { ShieldCheck, ShieldAlert, ShieldX } from "lucide-react";
import type { AnalysisResult } from "../lib/types";
import { Card } from "./ui";

export default function RecommendationPanel({
  result,
}: {
  result: AnalysisResult;
}) {
  const rec = result.recommendation;
  const winner = result.routes.find(
    (r) => r.id === rec.recommended_route_id
  );

  let tone: "safe" | "warn" | "danger" = "safe";
  if (rec.all_routes_no_travel) tone = "danger";
  else if (rec.winner_contains_no_travel || !rec.winner_assessment_complete)
    tone = "warn";

  const palette = {
    safe: {
      bg: "bg-green-50",
      border: "border-green-200",
      text: "text-green-900",
      icon: <ShieldCheck className="h-6 w-6 text-green-600" />,
    },
    warn: {
      bg: "bg-amber-50",
      border: "border-amber-200",
      text: "text-amber-900",
      icon: <ShieldAlert className="h-6 w-6 text-amber-600" />,
    },
    danger: {
      bg: "bg-red-50",
      border: "border-red-300",
      text: "text-red-900",
      icon: <ShieldX className="h-6 w-6 text-red-600" />,
    },
  }[tone];

  return (
    <Card className={`border ${palette.border} ${palette.bg} p-4`}>
      <div className="flex items-start gap-3">
        <div className="mt-0.5 shrink-0">{palette.icon}</div>
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Recommendation
          </div>
          <h3 className={`text-sm font-bold ${palette.text}`}>
            {rec.headline}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
            {rec.explanation}
          </p>
          {winner && !rec.all_routes_no_travel && (
            <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600">
              <span className="rounded-full bg-white px-2 py-0.5 font-medium shadow-sm">
                Severe: {winner.statistics.miles_severe.toFixed(1)} mi
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 font-medium shadow-sm">
                High: {winner.statistics.miles_high.toFixed(1)} mi
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 font-medium shadow-sm">
                Avg risk: {winner.statistics.average_risk.toFixed(2)}
              </span>
            </div>
          )}
          {!result.weather_data_available && (
            <p className="mt-2 rounded-md bg-white/70 px-2 py-1 text-[11px] font-medium text-amber-800">
              ⚠ No live weather data was available for this trip. Treat all
              classifications as UNKNOWN until a forecast is obtainable.
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
