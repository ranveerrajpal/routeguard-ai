// Geographic helpers for navigation. All coordinates are [lng, lat] (GeoJSON /
// MapLibre order), which is exactly how the backend returns route geometry.

export type LngLat = [number, number];

const EARTH_RADIUS_M = 6_371_000;
export const METERS_PER_MILE = 1609.344;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function haversineMeters(a: LngLat, b: LngLat): number {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const p1 = lat1 * DEG2RAD;
  const p2 = lat2 * DEG2RAD;
  const dphi = (lat2 - lat1) * DEG2RAD;
  const dlmb = (lon2 - lon1) * DEG2RAD;
  const h =
    Math.sin(dphi / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dlmb / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Initial bearing from a -> b in degrees [0, 360). */
export function bearing(a: LngLat, b: LngLat): number {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const phi1 = lat1 * DEG2RAD;
  const phi2 = lat2 * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return (Math.atan2(y, x) * RAD2DEG + 360) % 360;
}

/** Cumulative distance (m) at every vertex of a polyline. */
export function cumulativeMeters(coords: LngLat[]): number[] {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) {
    cum.push(cum[i - 1] + haversineMeters(coords[i - 1], coords[i]));
  }
  return cum;
}

/** Interpolate a coordinate at a target distance (m) along the polyline. */
export function interpolateAlong(
  coords: LngLat[],
  cum: number[],
  targetM: number
): LngLat {
  const total = cum[cum.length - 1];
  if (targetM <= 0) return coords[0];
  if (targetM >= total) return coords[coords.length - 1];
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < targetM) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(lo - 1, 0);
  const segLen = cum[i + 1] - cum[i] || 1e-9;
  const t = (targetM - cum[i]) / segLen;
  const [x1, y1] = coords[i];
  const [x2, y2] = coords[i + 1];
  return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
}

export interface Projection {
  snapped: LngLat; // closest point on the route (map-matched)
  distanceAlongM: number; // cumulative distance of the snapped point
  offsetM: number; // perpendicular distance from route (GPS vs route)
  segIndex: number;
}

/**
 * Map-matching: project a point onto the route polyline, returning the nearest
 * on-route position and how far along the route it is. Uses a local
 * equirectangular approximation (accurate at street scale). An optional search
 * window around a previous segment index keeps this cheap for long routes.
 */
export function projectToRoute(
  coords: LngLat[],
  cum: number[],
  point: LngLat,
  fromIndex = 0,
  window = 0
): Projection {
  const latRef = point[1] * DEG2RAD;
  const kx = Math.cos(latRef) * 111_320; // m per deg lon
  const ky = 110_540; // m per deg lat
  const px = point[0] * kx;
  const py = point[1] * ky;

  let start = 0;
  let end = coords.length - 1;
  if (window > 0) {
    start = Math.max(0, fromIndex - 2);
    end = Math.min(coords.length - 1, fromIndex + window);
  }

  let best = {
    dist2: Infinity,
    segIndex: 0,
    t: 0,
    sx: coords[0][0],
    sy: coords[0][1],
  };

  for (let i = start; i < end; i++) {
    const ax = coords[i][0] * kx;
    const ay = coords[i][1] * ky;
    const bx = coords[i + 1][0] * kx;
    const by = coords[i + 1][1] * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-9;
    let t = ((px - ax) * dx + (py - ay) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    const d2 = (px - cx) ** 2 + (py - cy) ** 2;
    if (d2 < best.dist2) {
      best = {
        dist2: d2,
        segIndex: i,
        t,
        sx: coords[i][0] + t * (coords[i + 1][0] - coords[i][0]),
        sy: coords[i][1] + t * (coords[i + 1][1] - coords[i][1]),
      };
    }
  }

  const segLen = cum[best.segIndex + 1] - cum[best.segIndex];
  return {
    snapped: [best.sx, best.sy],
    distanceAlongM: cum[best.segIndex] + best.t * segLen,
    offsetM: Math.sqrt(best.dist2),
    segIndex: best.segIndex,
  };
}

export function metersToMiles(m: number): number {
  return m / METERS_PER_MILE;
}
export function mpsToMph(mps: number): number {
  return mps * 2.2369362921;
}
