import type { Map as MLMap } from "maplibre-gl"; // type-only: erased at build
import type { Route } from "../lib/types";

/**
 * Fit the map to all route geometries. Uses a plain bounds array (no runtime
 * maplibre import) so it can live outside the lazy-loaded map chunk.
 */
export function fitToRoutes(map: MLMap, routes: Route[]) {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const r of routes) {
    for (const [lng, lat] of r.coordinates) {
      if (lng < minLng) minLng = lng;
      if (lat < minLat) minLat = lat;
      if (lng > maxLng) maxLng = lng;
      if (lat > maxLat) maxLat = lat;
    }
  }
  if (!isFinite(minLng)) return;
  map.fitBounds(
    [
      [minLng, minLat],
      [maxLng, maxLat],
    ],
    { padding: 80, duration: 800 }
  );
}
