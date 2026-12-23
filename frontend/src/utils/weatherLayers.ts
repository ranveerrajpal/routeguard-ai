// Build GeoJSON for MapLibre weather layers from backend route data.
// Coordinates are [lng, lat] — the same order the backend returns.

import type { Route, RiskLevel, Checkpoint } from "../lib/types";
import { RISK_COLORS } from "../lib/risk";
import {
  cumulativeMeters,
  interpolateAlong,
  METERS_PER_MILE,
  type LngLat,
} from "./geoUtils";
import type {
  Feature,
  FeatureCollection,
  LineString,
  Point,
} from "geojson";

function riskAt(cp: Checkpoint, hourOffset: number): RiskLevel {
  const e = cp.forecast_matrix?.[hourOffset];
  return e ? e.final_risk : cp.final_risk;
}

/**
 * Slice the route's real geometry into colored LineString segments bounded by
 * consecutive checkpoints. Each segment carries the risk of its downstream
 * checkpoint at the given forecast hour (same convention as the backend).
 */
export function buildHeatmapFC(
  route: Route,
  hourOffset: number
): FeatureCollection<LineString> {
  const coords = route.coordinates as LngLat[];
  if (coords.length < 2) return { type: "FeatureCollection", features: [] };
  const cum = cumulativeMeters(coords);
  const total = cum[cum.length - 1] || 1;
  const cps = route.checkpoints;
  const backendTotal =
    (cps[cps.length - 1]?.distance_from_origin_mi || route.total_distance_mi || 1) *
    METERS_PER_MILE;
  const scale = total / backendTotal;

  const features: Feature<LineString>[] = [];
  let vi = 0;
  for (let c = 0; c < cps.length - 1; c++) {
    const startM = cps[c].distance_from_origin_mi * METERS_PER_MILE * scale;
    const endM = cps[c + 1].distance_from_origin_mi * METERS_PER_MILE * scale;
    const risk = riskAt(cps[c + 1], hourOffset);
    const positions: LngLat[] = [interpolateAlong(coords, cum, startM)];
    while (vi < cum.length && cum[vi] <= startM) vi++;
    while (vi < cum.length && cum[vi] < endM) {
      positions.push(coords[vi]);
      vi++;
    }
    positions.push(interpolateAlong(coords, cum, endM));
    features.push({
      type: "Feature",
      properties: { risk, color: RISK_COLORS[risk] },
      geometry: { type: "LineString", coordinates: positions },
    });
  }
  return { type: "FeatureCollection", features };
}

export function buildCheckpointsFC(
  route: Route,
  hourOffset: number
): FeatureCollection<Point> {
  const features: Feature<Point>[] = route.checkpoints
    .filter((cp) => !cp.is_origin && !cp.is_destination)
    .map((cp) => {
      const risk = riskAt(cp, hourOffset);
      return {
        type: "Feature",
        properties: {
          color: RISK_COLORS[risk],
          risk,
          index: cp.index,
          routeId: route.id,
        },
        geometry: { type: "Point", coordinates: [cp.lon, cp.lat] },
      };
    });
  return { type: "FeatureCollection", features };
}

export function routeLineFC(route: Route): FeatureCollection<LineString> {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { routeId: route.id },
        geometry: {
          type: "LineString",
          coordinates: route.coordinates as LngLat[],
        },
      },
    ],
  };
}
