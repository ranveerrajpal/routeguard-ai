import { useCallback, useEffect, useMemo, useState } from "react";
import {
  HAZARD_META,
  hazardStatus,
  type Hazard,
  type HazardType,
} from "../lib/hazards";

const KEY = "rg_hazards";

function load(): Hazard[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

/**
 * Community road-hazard reports stored locally (local-first, works offline and
 * without a backend). Cross-device sync would require a backend service; until
 * then reports are visible on this device only.
 */
export function useHazards() {
  const [hazards, setHazards] = useState<Hazard[]>(load);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(hazards));
  }, [hazards]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const report = useCallback(
    (type: HazardType, description: string, lat: number, lon: number, photo?: string | null) => {
      const created = Date.now();
      const h: Hazard = {
        id: `${created}-${Math.random().toString(36).slice(2, 7)}`,
        type,
        description,
        lat,
        lon,
        createdAt: created,
        expiresAt: created + HAZARD_META[type].expiryH * 3600_000,
        confirms: 0,
        photo: photo || null,
      };
      setHazards((prev) => [h, ...prev].slice(0, 200));
      return h;
    },
    []
  );

  const confirm = useCallback((id: string) => {
    setHazards((prev) =>
      prev.map((h) =>
        h.id === id
          ? {
              ...h,
              confirms: h.confirms + 1,
              // Confirming a still-valid hazard extends its life a little.
              expiresAt: Math.max(
                h.expiresAt,
                Date.now() + HAZARD_META[h.type].expiryH * 3600_000 * 0.5
              ),
            }
          : h
      )
    );
  }, []);

  const resolve = useCallback((id: string) => {
    setHazards((prev) => prev.map((h) => (h.id === id ? { ...h, expiresAt: Date.now() - 1 } : h)));
  }, []);

  const active = useMemo(
    () => hazards.filter((h) => hazardStatus(h, now) !== "expired"),
    [hazards, now]
  );

  return { hazards, active, now, report, confirm, resolve };
}

export type HazardsStore = ReturnType<typeof useHazards>;
