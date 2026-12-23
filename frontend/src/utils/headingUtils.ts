// Heading / bearing smoothing so the truck icon and heading-up camera don't
// jitter when GPS heading is noisy.

/** Signed shortest angular difference b - a in degrees, range (-180, 180]. */
export function angleDiff(a: number, b: number): number {
  let d = ((b - a + 540) % 360) - 180;
  if (d === -180) d = 180;
  return d;
}

export function normalizeAngle(a: number): number {
  return ((a % 360) + 360) % 360;
}

/**
 * Exponentially smooth a heading toward a target, taking the shortest rotation
 * path. ``factor`` in [0,1] — higher snaps faster. Small changes below
 * ``deadband`` degrees are ignored to avoid shimmer.
 */
export function smoothHeading(
  current: number,
  target: number,
  factor = 0.2,
  deadband = 2
): number {
  const diff = angleDiff(current, target);
  if (Math.abs(diff) < deadband) return current;
  return normalizeAngle(current + diff * factor);
}

/** Describe a turn from the change in bearing between two segments. */
export type Maneuver =
  | "straight"
  | "slight-left"
  | "left"
  | "sharp-left"
  | "slight-right"
  | "right"
  | "sharp-right";

export function classifyTurn(fromBearing: number, toBearing: number): Maneuver {
  const d = angleDiff(fromBearing, toBearing); // + = right, - = left
  const a = Math.abs(d);
  if (a < 20) return "straight";
  if (d > 0) {
    if (a < 45) return "slight-right";
    if (a < 110) return "right";
    return "sharp-right";
  }
  if (a < 45) return "slight-left";
  if (a < 110) return "left";
  return "sharp-left";
}
