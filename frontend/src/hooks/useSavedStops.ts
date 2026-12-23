import { useCallback, useEffect, useState } from "react";
import type { Poi } from "../lib/poiTypes";

export interface SavedStop {
  id: string;
  name: string;
  category: string;
  subtype: string;
  lat: number;
  lon: number;
  phone: string | null;
  savedAt: number;
}

const KEY = "rg_saved_stops";

function load(): SavedStop[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

/** Saved stops persisted locally (no backend, privacy-friendly). */
export function useSavedStops() {
  const [stops, setStops] = useState<SavedStop[]>(load);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(stops));
  }, [stops]);

  const add = useCallback((poi: Poi) => {
    setStops((prev) => {
      if (prev.some((s) => s.id === poi.id)) return prev;
      return [
        {
          id: poi.id,
          name: poi.name,
          category: poi.category,
          subtype: poi.subtype,
          lat: poi.lat,
          lon: poi.lon,
          phone: poi.phone,
          savedAt: Date.now(),
        },
        ...prev,
      ];
    });
  }, []);

  const remove = useCallback(
    (id: string) => setStops((prev) => prev.filter((s) => s.id !== id)),
    []
  );

  const has = useCallback((id: string) => stops.some((s) => s.id === id), [stops]);

  return { stops, add, remove, has };
}
