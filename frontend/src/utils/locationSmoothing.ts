// GPS reliability helpers: reject impossible jumps and derive speed when the
// browser does not supply it.

import { haversineMeters, mpsToMph, type LngLat } from "./geoUtils";

export interface RawFix {
  lng: number;
  lat: number;
  accuracy: number; // meters
  speed: number | null; // m/s from GPS, may be null
  heading: number | null; // degrees from GPS, may be null
  timestamp: number; // ms
}

// A truck won't exceed ~180 km/h; anything faster between fixes is noise.
const MAX_PLAUSIBLE_MPS = 50;

/**
 * Decide whether a new fix should be rejected as an outlier relative to the
 * previous accepted fix (implied speed physically impossible). Very first fix
 * is always accepted.
 */
export function isOutlier(prev: RawFix | null, next: RawFix): boolean {
  if (!prev) return false;
  const dt = (next.timestamp - prev.timestamp) / 1000;
  if (dt <= 0) return true;
  const d = haversineMeters([prev.lng, prev.lat], [next.lng, next.lat]);
  const impliedMps = d / dt;
  // Allow large jumps if the accuracy circle is wide (genuine coarse fix).
  const tolerance = MAX_PLAUSIBLE_MPS + next.accuracy / dt;
  return impliedMps > tolerance;
}

export interface SpeedInfo {
  mph: number;
  estimated: boolean; // true when derived from positions, not GPS
}

export function deriveSpeed(prev: RawFix | null, next: RawFix): SpeedInfo {
  if (next.speed != null && next.speed >= 0) {
    return { mph: Math.round(mpsToMph(next.speed)), estimated: false };
  }
  if (prev) {
    const dt = (next.timestamp - prev.timestamp) / 1000;
    if (dt > 0) {
      const d = haversineMeters([prev.lng, prev.lat], [next.lng, next.lat]);
      const mps = Math.min(d / dt, MAX_PLAUSIBLE_MPS);
      return { mph: Math.round(mpsToMph(mps)), estimated: true };
    }
  }
  return { mph: 0, estimated: true };
}

export type AccuracyTier = "excellent" | "good" | "fair" | "poor";

export function accuracyTier(accuracyM: number): AccuracyTier {
  if (accuracyM <= 10) return "excellent";
  if (accuracyM <= 30) return "good";
  if (accuracyM <= 75) return "fair";
  return "poor";
}

export const toLngLat = (f: RawFix): LngLat => [f.lng, f.lat];
