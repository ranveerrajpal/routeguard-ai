import { useCallback, useEffect, useRef, useState } from "react";
import {
  bearing,
  cumulativeMeters,
  interpolateAlong,
  type LngLat,
} from "../utils/geoUtils";
import type { RawFix } from "../utils/locationSmoothing";

/**
 * Simulated GPS driver for demo / testing WITHOUT a physical device. It walks a
 * fix along the real route geometry at a chosen speed. It is always surfaced in
 * the UI as "Simulated" — never as live GPS — so the GPS-connected indicator is
 * never faked.
 *
 * ``wrongTurn()`` makes the sim deliberately veer OFF the route (perpendicular),
 * which trips the app's off-route detection and triggers a reroute — handy for
 * demonstrating the "took a wrong turn → get the correct path back" flow.
 */
// Demo time-compression (simulated seconds per real second). Halved so the
// drive is calmer and turns are easy to follow.
const TIME_SCALE = 2.5;
const MAX_DEVIATION_M = 220; // how far the "wrong turn" can drift before capping

export function useSimulatedDrive(coords: LngLat[] | null, speedMph = 55) {
  const [fix, setFix] = useState<RawFix | null>(null);
  const [running, setRunning] = useState(false);
  const distM = useRef(0);
  const raf = useRef<number | null>(null);
  const last = useRef<number>(0);
  const lastEmit = useRef<number>(0);

  // Off-route "wrong turn" deviation.
  const deviatingRef = useRef(false);
  const lateralRef = useRef(0);
  const devRef = useRef<{ lng: number; lat: number; dLng: number; dLat: number; bearing: number } | null>(null);

  const cum = useRef<number[]>([]);
  useEffect(() => {
    cum.current = coords ? cumulativeMeters(coords) : [];
    distM.current = 0;
    // A new route (e.g. after a reroute) cancels any deviation.
    deviatingRef.current = false;
    lateralRef.current = 0;
  }, [coords]);

  const tick = useCallback(
    (ts: number) => {
      if (!coords || coords.length < 2) return;
      const total = cum.current[cum.current.length - 1] || 0;
      const dt = last.current ? (ts - last.current) / 1000 : 0;
      last.current = ts;
      const mps = (speedMph * 1609.344) / 3600;
      const emitNow = (lng: number, lat: number, heading: number, speed: number) => {
        if (ts - lastEmit.current >= 200 || lastEmit.current === 0) {
          lastEmit.current = ts;
          setFix({ lng, lat, accuracy: 6, speed, heading, timestamp: Date.now() });
        }
      };

      // ---- Wrong-turn deviation: drive perpendicular, off the route ----
      if (deviatingRef.current && devRef.current) {
        lateralRef.current = Math.min(MAX_DEVIATION_M, lateralRef.current + mps * dt * TIME_SCALE);
        const d = devRef.current;
        emitNow(
          d.lng + d.dLng * lateralRef.current,
          d.lat + d.dLat * lateralRef.current,
          d.bearing,
          mps
        );
        raf.current = requestAnimationFrame(tick);
        return;
      }

      // ---- Normal: advance along the route ----
      distM.current = Math.min(total, distM.current + mps * dt * TIME_SCALE);
      const done = distM.current >= total;
      if (ts - lastEmit.current >= 200 || done || lastEmit.current === 0) {
        const here = interpolateAlong(coords, cum.current, distM.current);
        const ahead = interpolateAlong(coords, cum.current, Math.min(total, distM.current + 25));
        emitNow(here[0], here[1], bearing(here, ahead), mps);
      }

      if (distM.current < total) raf.current = requestAnimationFrame(tick);
      else setRunning(false);
    },
    [coords, speedMph]
  );

  const start = useCallback(() => {
    if (!coords || coords.length < 2) return;
    if (raf.current) cancelAnimationFrame(raf.current); // never run two loops
    setRunning(true);
    last.current = 0;
    lastEmit.current = 0;
    raf.current = requestAnimationFrame(tick);
  }, [coords, tick]);

  const pause = useCallback(() => {
    setRunning(false);
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    last.current = 0;
  }, []);

  const reset = useCallback(() => {
    pause();
    distM.current = 0;
    deviatingRef.current = false;
    lateralRef.current = 0;
    setFix(null);
  }, [pause]);

  // Simulate taking a wrong turn: veer off the route perpendicular to travel.
  const wrongTurn = useCallback(() => {
    if (!coords || coords.length < 2) return;
    const total = cum.current[cum.current.length - 1] || 0;
    const here = interpolateAlong(coords, cum.current, distM.current);
    const ahead = interpolateAlong(coords, cum.current, Math.min(total, distM.current + 25));
    const perpB = (bearing(here, ahead) + 90) % 360; // turn off to the right
    const rad = (perpB * Math.PI) / 180;
    const latRad = (here[1] * Math.PI) / 180;
    devRef.current = {
      lng: here[0],
      lat: here[1],
      dLng: Math.sin(rad) / (111320 * Math.cos(latRad)),
      dLat: Math.cos(rad) / 111320,
      bearing: perpB,
    };
    lateralRef.current = 0;
    deviatingRef.current = true;
    if (!running) start();
  }, [coords, running, start]);

  useEffect(() => () => pause(), [pause]);

  return { fix, running, start, pause, reset, wrongTurn };
}
