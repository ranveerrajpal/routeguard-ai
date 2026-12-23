import { useCallback, useEffect, useState } from "react";
import { fetchPois } from "../services/poiService";
import type { Poi, PoiCategory } from "../lib/poiTypes";
import { cumulativeMeters, projectToRoute, type LngLat } from "../utils/geoUtils";

interface Center {
  lat: number;
  lon: number;
}

/**
 * Fetch nearby POIs — only when `enabled` (i.e. the relevant section is open),
 * so Overpass is hit on demand, not continuously. When route geometry is
 * provided, each POI's perpendicular distance from the route is computed
 * client-side (no extra API calls).
 */
export function usePoi(
  center: Center | null,
  categories: PoiCategory[],
  enabled: boolean,
  routeCoords?: LngLat[] | null,
  radiusM = 15000
) {
  const [data, setData] = useState<Poi[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [disclaimer, setDisclaimer] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const refetch = useCallback(() => setReloadKey((k) => k + 1), []);

  const catKey = [...categories].sort().join(",");

  useEffect(() => {
    // Clear the previous section's results immediately so a slow new fetch never
    // shows stale data (e.g. switching Rest & Stops -> Fuel).
    setData([]);
    if (!enabled || !center) {
      setLoading(false);
      setError(null);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchPois(center.lat, center.lon, categories, radiusM, controller.signal, reloadKey > 0)
      .then((res) => {
        let results = res.results;
        if (routeCoords && routeCoords.length > 1) {
          const cum = cumulativeMeters(routeCoords);
          results = results.map((p) => {
            const proj = projectToRoute(routeCoords, cum, [p.lon, p.lat] as LngLat);
            return { ...p, distanceFromRouteMi: proj.offsetM / 1609.344 };
          });
        }
        setData(results);
        setDisclaimer(res.disclaimer);
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, center?.lat, center?.lon, catKey, radiusM, routeCoords, reloadKey]);

  return { data, loading, error, disclaimer, refetch };
}
