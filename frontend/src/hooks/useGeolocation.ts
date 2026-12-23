import { useCallback, useEffect, useRef, useState } from "react";
import {
  deriveSpeed,
  isOutlier,
  type RawFix,
  type SpeedInfo,
} from "../utils/locationSmoothing";

export type GpsStatus =
  | "idle"
  | "prompting"
  | "granted"
  | "denied"
  | "unavailable"
  | "timeout"
  | "unsupported"
  | "error";

export interface GeolocationState {
  status: GpsStatus;
  fix: RawFix | null;
  speed: SpeedInfo | null;
  error: string | null;
  lastUpdate: number | null;
  /** True when no fresh fix has arrived recently (tab suspended / signal lost). */
  stale: boolean;
}

// Only declare the signal "lost" after this long with no fix AT ALL. A
// heartbeat (below) actively refreshes the position so a stationary vehicle
// never falsely shows "GPS lost".
const STALE_MS = 30000;
const HEARTBEAT_MS = 7000;

export function useGeolocation() {
  const [state, setState] = useState<GeolocationState>({
    status: "idle",
    fix: null,
    speed: null,
    error: null,
    lastUpdate: null,
    stale: false,
  });
  const prevFix = useRef<RawFix | null>(null);
  const watchId = useRef<number | null>(null);

  const onPosition = useCallback((pos: GeolocationPosition) => {
    const next: RawFix = {
      lng: pos.coords.longitude,
      lat: pos.coords.latitude,
      accuracy: pos.coords.accuracy ?? 9999,
      speed: pos.coords.speed,
      heading: Number.isFinite(pos.coords.heading) ? pos.coords.heading : null,
      timestamp: pos.timestamp,
    };
    const prev = prevFix.current;
    // Duplicate / stale-timestamp fix (common from cached heartbeat reads):
    // treat as a keep-alive — refresh liveness but keep the last good fix.
    if (prev && next.timestamp <= prev.timestamp) {
      setState((s) => ({ ...s, status: "granted", lastUpdate: Date.now(), stale: false }));
      return;
    }
    if (isOutlier(prev, next)) return; // drop impossible jumps
    const speed = deriveSpeed(prevFix.current, next);
    prevFix.current = next;
    setState((s) => ({
      ...s,
      status: "granted",
      fix: next,
      speed,
      error: null,
      lastUpdate: Date.now(),
      stale: false,
    }));
  }, []);

  const onError = useCallback((err: GeolocationPositionError) => {
    setState((s) => ({
      ...s,
      status:
        err.code === err.PERMISSION_DENIED
          ? "denied"
          : err.code === err.TIMEOUT
          ? "timeout"
          : "unavailable",
      error: err.message,
    }));
  }, []);

  const request = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setState((s) => ({ ...s, status: "unsupported", error: "Geolocation not supported." }));
      return;
    }
    setState((s) => ({ ...s, status: "prompting", error: null }));
    const opts: PositionOptions = {
      enableHighAccuracy: true,
      maximumAge: 2000,
      timeout: 15000,
    };
    navigator.geolocation.getCurrentPosition(onPosition, onError, opts);
    if (watchId.current == null) {
      watchId.current = navigator.geolocation.watchPosition(onPosition, onError, opts);
    }
  }, [onPosition, onError]);

  const stop = useCallback(() => {
    if (watchId.current != null) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
  }, []);

  // Heartbeat: actively re-read the position on an interval. watchPosition only
  // fires when the position *changes*, so without this a stationary vehicle (or
  // a desk test) would stop receiving updates and wrongly look "lost". A cached
  // fix (maximumAge) answers instantly and keeps tracking alive; a genuine
  // failure simply lets the staleness timer below take over.
  const statusRef = useRef(state.status);
  statusRef.current = state.status;
  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    const beat = setInterval(() => {
      if (statusRef.current !== "granted") return;
      navigator.geolocation.getCurrentPosition(onPosition, () => {}, {
        enableHighAccuracy: true,
        maximumAge: HEARTBEAT_MS,
        timeout: 12000,
      });
    }, HEARTBEAT_MS);
    return () => clearInterval(beat);
  }, [onPosition]);

  // Mark tracking as stale only after a long gap with no fix at all.
  useEffect(() => {
    const t = setInterval(() => {
      setState((s) => {
        if (s.status !== "granted" || !s.lastUpdate) return s;
        const isStale = Date.now() - s.lastUpdate > STALE_MS;
        return isStale === s.stale ? s : { ...s, stale: isStale };
      });
    }, 4000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => () => stop(), [stop]);

  return { ...state, request, stop };
}
