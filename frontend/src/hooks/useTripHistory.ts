import { useCallback, useEffect, useState } from "react";
import type { TripSummaryData } from "../components/dashboard/TripSummary";

const KEY = "rg_trip_history";

export interface TripRecord extends TripSummaryData {
  id: string;
}

function load(): TripRecord[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

export function useTripHistory() {
  const [trips, setTrips] = useState<TripRecord[]>(load);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(trips));
  }, [trips]);

  const add = useCallback((s: TripSummaryData) => {
    setTrips((prev) => [{ ...s, id: `${s.startedAt}-${s.endedAt}` }, ...prev].slice(0, 50));
  }, []);
  const clear = useCallback(() => setTrips([]), []);

  return { trips, add, clear };
}
