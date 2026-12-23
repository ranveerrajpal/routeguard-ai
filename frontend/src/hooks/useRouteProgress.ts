import { useMemo, useRef } from "react";
import type { Checkpoint, Route } from "../lib/types";
import {
  cumulativeMeters,
  bearing,
  interpolateAlong,
  projectToRoute,
  METERS_PER_MILE,
  type LngLat,
} from "../utils/geoUtils";
import {
  buildManeuvers,
  MANEUVER_LABEL,
  stepInstruction,
  stepIconType,
} from "../utils/navInstructions";
import type { RawFix } from "../utils/locationSmoothing";

interface StepManeuver {
  atM: number;
  label: string;
  type: string;
}

export interface RouteProgress {
  snapped: LngLat | null;
  routeHeading: number | null;
  offsetM: number;
  distanceAlongMi: number;
  distanceRemainingMi: number;
  totalMi: number;
  percent: number;
  etaMs: number | null;
  remainingDurationS: number | null;
  nextManeuver: { label: string; distanceM: number; type: string; atM: number } | null;
  nextCheckpoint: { checkpoint: Checkpoint; distanceMi: number } | null;
  upcomingCheckpoints: Checkpoint[];
}

export function useRouteProgress(
  route: Route | null,
  fix: RawFix | null
): RouteProgress {
  // Geometry derivations are memoized per route so they are computed once.
  const geom = useMemo(() => {
    if (!route) return null;
    const coords = route.coordinates as LngLat[];
    const cum = cumulativeMeters(coords);
    const maneuvers = buildManeuvers(coords, cum);
    // Real OSRM turn-by-turn steps (with roundabout exits), projected onto the
    // route so we know where along the path each maneuver happens.
    const stepManeuvers: StepManeuver[] = (route.steps || [])
      .filter((s) => s.lat != null && s.lng != null && s.type !== "depart")
      .map((s) => ({
        atM: projectToRoute(coords, cum, [s.lng as number, s.lat as number], 0, 0)
          .distanceAlongM,
        label: stepInstruction(s),
        type: stepIconType(s),
      }))
      .sort((a, b) => a.atM - b.atM);
    return { coords, cum, maneuvers, stepManeuvers, totalM: cum[cum.length - 1] };
  }, [route]);

  const lastSeg = useRef(0);

  return useMemo(() => {
    const empty: RouteProgress = {
      snapped: null,
      routeHeading: null,
      offsetM: 0,
      distanceAlongMi: 0,
      distanceRemainingMi: route?.total_distance_mi ?? 0,
      totalMi: route?.total_distance_mi ?? 0,
      percent: 0,
      etaMs: null,
      remainingDurationS: route?.total_duration_s ?? null,
      nextManeuver: null,
      nextCheckpoint: route?.checkpoints?.[1]
        ? { checkpoint: route.checkpoints[1], distanceMi: route.checkpoints[1].distance_from_origin_mi }
        : null,
      upcomingCheckpoints: route?.checkpoints ?? [],
    };
    if (!route || !geom || !fix) return empty;

    const { coords, cum, maneuvers, totalM } = geom;
    let proj = projectToRoute(
      coords,
      cum,
      [fix.lng, fix.lat],
      lastSeg.current,
      lastSeg.current > 0 ? 400 : 0 // window search once moving
    );
    // A poor windowed match means the position jumped (e.g. switching
    // Simulate <-> Live GPS, or a GPS teleport): re-match against the WHOLE
    // route so the truck snaps to the point actually nearest the new position.
    if (proj.offsetM > 150) {
      proj = projectToRoute(coords, cum, [fix.lng, fix.lat], 0, 0);
    }
    lastSeg.current = proj.segIndex;

    const alongM = proj.distanceAlongM;
    const remainingM = Math.max(0, totalM - alongM);
    const totalMi = totalM / METERS_PER_MILE;
    const percent = totalM > 0 ? Math.min(100, (alongM / totalM) * 100) : 0;

    // Route heading at the snapped point (for heading-up when GPS heading absent).
    const ahead = interpolateAlong(coords, cum, Math.min(totalM, alongM + 20));
    const routeHeading = bearing(proj.snapped, ahead);

    // Remaining duration from the routing estimate, scaled by remaining fraction.
    const remainingDurationS =
      totalM > 0 ? route.total_duration_s * (remainingM / totalM) : 0;
    const etaMs = Date.now() + remainingDurationS * 1000;

    // Next maneuver ahead of current position — prefer real OSRM steps (with
    // roundabout exits); fall back to geometry-derived turns if unavailable.
    let nextManeuver: RouteProgress["nextManeuver"] = null;
    if (geom.stepManeuvers.length > 0) {
      const s = geom.stepManeuvers.find((m) => m.atM > alongM + 8);
      if (s) nextManeuver = { label: s.label, distanceM: s.atM - alongM, type: s.type, atM: s.atM };
    } else {
      const m = maneuvers.find((x) => x.distanceAlongM > alongM + 8);
      if (m)
        nextManeuver = {
          label: MANEUVER_LABEL[m.type],
          distanceM: m.distanceAlongM - alongM,
          type: m.type,
          atM: m.distanceAlongM,
        };
    }

    // Checkpoints strictly ahead.
    const alongMi = alongM / METERS_PER_MILE;
    const upcoming = route.checkpoints.filter(
      (c) => c.distance_from_origin_mi > alongMi + 0.05
    );
    const nextCp = upcoming[0]
      ? {
          checkpoint: upcoming[0],
          distanceMi: upcoming[0].distance_from_origin_mi - alongMi,
        }
      : null;

    return {
      snapped: proj.snapped,
      routeHeading,
      offsetM: proj.offsetM,
      distanceAlongMi: alongMi,
      distanceRemainingMi: remainingM / METERS_PER_MILE,
      totalMi,
      percent,
      etaMs,
      remainingDurationS,
      nextManeuver,
      nextCheckpoint: nextCp,
      upcomingCheckpoints: upcoming,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, geom, fix?.lng, fix?.lat, fix?.timestamp]);
}
