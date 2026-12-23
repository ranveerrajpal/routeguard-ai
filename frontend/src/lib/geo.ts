import type { Checkpoint, RiskLevel, Route, ForecastMatrixEntry } from "./types";

const METERS_PER_MILE = 1609.344;
const EARTH_RADIUS_M = 6_371_000;

export type LatLng = [number, number]; // [lat, lon] for Leaflet

/** Convert backend [lon, lat] geometry to Leaflet [lat, lon]. */
export function toLatLngs(coords: [number, number][]): LatLng[] {
  return coords.map(([lon, lat]) => [lat, lon]);
}

function haversineMi(a: LatLng, b: LatLng): number {
  const [lat1, lon1] = a;
  const [lat2, lon2] = b;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dphi = ((lat2 - lat1) * Math.PI) / 180;
  const dlmb = ((lon2 - lon1) * Math.PI) / 180;
  const h =
    Math.sin(dphi / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dlmb / 2) ** 2;
  const m = 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
  return m / METERS_PER_MILE;
}

/** Cumulative mileage along a Leaflet polyline. */
export function cumulativeMiles(latlngs: LatLng[]): number[] {
  const cum = [0];
  for (let i = 1; i < latlngs.length; i++) {
    cum.push(cum[i - 1] + haversineMi(latlngs[i - 1], latlngs[i]));
  }
  return cum;
}

export interface RiskSegment {
  positions: LatLng[];
  risk: RiskLevel;
}

/**
 * Slice a route's real geometry into colored segments bounded by consecutive
 * checkpoints. Each segment is assigned the risk of its DOWNSTREAM checkpoint
 * (the same convention used by the backend aggregation) at the given forecast
 * hour offset. This produces the weather heatmap corridor along real roads.
 */
export function buildRiskSegments(
  route: Route,
  hourOffset: number
): RiskSegment[] {
  const latlngs = toLatLngs(route.coordinates);
  if (latlngs.length < 2) return [];
  const cum = cumulativeMiles(latlngs);
  const total = cum[cum.length - 1] || 1;

  // Scale backend checkpoint distances to the client-measured total so the
  // boundaries line up even if haversine totals differ slightly.
  const cps = route.checkpoints;
  const backendTotal =
    cps[cps.length - 1]?.distance_from_origin_mi || route.total_distance_mi || 1;
  const scale = total / backendTotal;

  const riskAt = (cp: Checkpoint): RiskLevel => {
    const entry: ForecastMatrixEntry | undefined =
      cp.forecast_matrix?.[hourOffset];
    return entry ? entry.final_risk : cp.final_risk;
  };

  const segments: RiskSegment[] = [];
  let vi = 0; // vertex index pointer into latlngs

  for (let c = 0; c < cps.length - 1; c++) {
    const startMi = cps[c].distance_from_origin_mi * scale;
    const endMi = cps[c + 1].distance_from_origin_mi * scale;
    const risk = riskAt(cps[c + 1]); // downstream checkpoint

    const positions: LatLng[] = [];
    // Interpolate the exact start point.
    positions.push(interpolateAt(latlngs, cum, startMi));
    // Collect all geometry vertices strictly inside (startMi, endMi).
    while (vi < cum.length && cum[vi] <= startMi) vi++;
    while (vi < cum.length && cum[vi] < endMi) {
      positions.push(latlngs[vi]);
      vi++;
    }
    positions.push(interpolateAt(latlngs, cum, endMi));
    segments.push({ positions, risk });
  }
  return segments;
}

function interpolateAt(latlngs: LatLng[], cum: number[], targetMi: number): LatLng {
  const total = cum[cum.length - 1];
  if (targetMi <= 0) return latlngs[0];
  if (targetMi >= total) return latlngs[latlngs.length - 1];
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < targetMi) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(lo - 1, 0);
  const segLen = cum[i + 1] - cum[i] || 1e-9;
  const f = (targetMi - cum[i]) / segLen;
  const [lat1, lon1] = latlngs[i];
  const [lat2, lon2] = latlngs[i + 1];
  return [lat1 + f * (lat2 - lat1), lon1 + f * (lon2 - lon1)];
}
