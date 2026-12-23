import type { AnalysisResult } from "../lib/types";

/**
 * Merge a freshly-fetched analysis into the current one WITHOUT disrupting the
 * drive: each existing route keeps its original geometry and identity, but
 * adopts the refreshed checkpoints (weather + forecast matrix), statistics and
 * ETA for the matching route id. Routes with no match are left untouched.
 *
 * This lets us re-poll live weather while navigating without re-routing the
 * driver or moving the line under the truck.
 */
export function mergeWeather(
  current: AnalysisResult,
  fresh: AnalysisResult
): AnalysisResult {
  const freshById = new Map(fresh.routes.map((r) => [r.id, r]));
  const routes = current.routes.map((r) => {
    const n = freshById.get(r.id);
    if (!n) return r;
    return {
      ...r,
      checkpoints: n.checkpoints,
      statistics: n.statistics,
      eta: n.eta,
      rank: n.rank,
      is_recommended: n.is_recommended,
    };
  });
  return {
    ...current,
    routes,
    ranking: fresh.ranking,
    recommendation: fresh.recommendation,
    departure_datetime: fresh.departure_datetime,
    weather_data_available: fresh.weather_data_available,
  };
}
