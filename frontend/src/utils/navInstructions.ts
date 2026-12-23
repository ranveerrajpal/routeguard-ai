// Derive turn-by-turn maneuvers from the real route geometry (bearing changes).
// This is computed from actual geometry — not invented — and serves as the
// turn-guidance source without requiring any backend change.

import { bearing, interpolateAlong, type LngLat } from "./geoUtils";
import { classifyTurn, type Maneuver } from "./headingUtils";
import type { RouteStep } from "../lib/types";

export interface ManeuverPoint {
  distanceAlongM: number;
  type: Maneuver;
}

const LOOK_M = 35; // look-back / look-ahead window to smooth micro-vertices
const MERGE_M = 60; // merge maneuvers closer than this

export function buildManeuvers(coords: LngLat[], cum: number[]): ManeuverPoint[] {
  const total = cum[cum.length - 1];
  const points: ManeuverPoint[] = [];
  for (let i = 1; i < coords.length - 1; i++) {
    const d = cum[i];
    if (d < LOOK_M || d > total - LOOK_M) continue;
    const back = interpolateAlong(coords, cum, d - LOOK_M);
    const fwd = interpolateAlong(coords, cum, d + LOOK_M);
    const type = classifyTurn(bearing(back, coords[i]), bearing(coords[i], fwd));
    if (type !== "straight") points.push({ distanceAlongM: d, type });
  }
  // Merge close-together maneuvers, keeping the first.
  const merged: ManeuverPoint[] = [];
  for (const p of points) {
    const prev = merged[merged.length - 1];
    if (prev && p.distanceAlongM - prev.distanceAlongM < MERGE_M) continue;
    merged.push(p);
  }
  return merged;
}

export const MANEUVER_LABEL: Record<Maneuver, string> = {
  straight: "Continue straight",
  "slight-left": "Bear slightly left",
  left: "Turn left",
  "sharp-left": "Sharp left",
  "slight-right": "Bear slightly right",
  right: "Turn right",
  "sharp-right": "Sharp right",
};

export function formatDistanceShort(meters: number): string {
  const miles = meters / 1609.344;
  if (miles < 0.1) return `${Math.round(meters / 0.3048 / 10) * 10} ft`;
  if (miles < 10) return `${miles.toFixed(1)} mi`;
  return `${Math.round(miles)} mi`;
}

// ---- Turn-by-turn instructions from real OSRM steps ----
const ORDINALS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh"];
function ordinal(n: number): string {
  return ORDINALS[n] || `${n}th`;
}

function dirWord(modifier: string | null): string {
  switch (modifier) {
    case "slight left":
      return "slightly left";
    case "slight right":
      return "slightly right";
    case "sharp left":
      return "sharp left";
    case "sharp right":
      return "sharp right";
    case "uturn":
      return "around";
    default:
      return modifier || "straight";
  }
}

/** Icon key understood by NavInstructionBar. */
export function stepIconType(step: RouteStep): string {
  const t = step.type;
  if (t === "roundabout" || t === "rotary") return "roundabout";
  if (t === "arrive") return "arrive";
  if (t === "merge") return "merge";
  const m = step.modifier || "straight";
  if (m.includes("left")) return m.includes("slight") ? "slight-left" : m.includes("sharp") ? "sharp-left" : "left";
  if (m.includes("right")) return m.includes("slight") ? "slight-right" : m.includes("sharp") ? "sharp-right" : "right";
  if (m === "uturn") return "left";
  return "straight";
}

/** Human-readable instruction for a step, incl. roundabout exit numbers. */
export function stepInstruction(step: RouteStep): string {
  const road = step.name ? ` onto ${step.name}` : "";
  const t = step.type;
  const m = step.modifier;

  if (t === "roundabout" || t === "rotary") {
    return step.exit
      ? `At the roundabout, take the ${ordinal(step.exit)} exit${road}`
      : `Enter the roundabout${road}`;
  }
  if (t === "arrive") return "Arrive at your destination";
  if (t === "depart") return road ? `Head out${road}` : "Start your trip";
  if (t === "on ramp") return `Take the ramp${m ? " on the " + dirWord(m) : ""}${road}`;
  if (t === "off ramp") return `Take the exit${m ? " " + dirWord(m) : ""}${road}`;
  if (t === "merge") return `Merge${m ? " " + dirWord(m) : ""}${road}`;
  if (t === "fork") return `Keep ${dirWord(m)}${road}`;
  if (t === "end of road") return `Turn ${dirWord(m)}${road}`;
  if (m === "straight" || !m) return `Continue${road}`;
  if (m === "uturn") return `Make a U-turn${road}`;
  return `Turn ${dirWord(m)}${road}`;
}
