import type { PoiCategory, PoiResponse } from "../lib/poiTypes";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "") ||
  "http://localhost:8000/api";

// In-memory client cache so switching sections / re-opening doesn't refetch.
const cache = new Map<string, { at: number; data: PoiResponse }>();
const TTL_MS = 10 * 60 * 1000;

export async function fetchPois(
  lat: number,
  lon: number,
  categories: PoiCategory[],
  radiusM = 15000,
  signal?: AbortSignal,
  bypassCache = false
): Promise<PoiResponse> {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}:${radiusM}:${[...categories]
    .sort()
    .join(",")}`;
  if (!bypassCache) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.data;
  }

  const url = `${API_BASE}/poi/?lat=${lat}&lon=${lon}&radius=${radiusM}&categories=${categories.join(
    ","
  )}`;
  const resp = await fetch(url, { signal });
  if (!resp.ok) {
    const t = await resp.text().catch(() => "");
    throw new Error(
      `Could not load nearby places (${resp.status}). ${t.slice(0, 120)}`
    );
  }
  const data = (await resp.json()) as PoiResponse;
  cache.set(key, { at: Date.now(), data });
  return data;
}
