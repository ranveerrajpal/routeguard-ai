import type { Poi } from "../lib/poiTypes";
import type { FeatureCollection, Point } from "geojson";
import {
  HAZARD_META,
  STATUS_LABEL,
  hazardStatus,
  ageLabel,
  type Hazard,
} from "../lib/hazards";

export function hazardsToGeoJSON(
  hazards: Hazard[],
  now = Date.now()
): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: hazards.map((h) => ({
      type: "Feature",
      properties: {
        id: h.id,
        label: HAZARD_META[h.type].label,
        color: HAZARD_META[h.type].color,
        description: h.description,
        statusLabel: STATUS_LABEL[hazardStatus(h, now)],
        age: ageLabel(h.createdAt, now),
      },
      geometry: { type: "Point", coordinates: [h.lon, h.lat] },
    })),
  };
}

export function poisToGeoJSON(pois: Poi[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: pois.map((p) => ({
      type: "Feature",
      properties: { id: p.id, category: p.category, name: p.name },
      geometry: { type: "Point", coordinates: [p.lon, p.lat] },
    })),
  };
}

const METERS_PER_MILE = 1609.344;
export const metersToMiles = (m: number) => m / METERS_PER_MILE;
