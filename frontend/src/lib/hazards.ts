export type HazardType =
  | "pothole"
  | "construction"
  | "closure"
  | "flood"
  | "landslide"
  | "accident"
  | "traffic"
  | "fallen_tree"
  | "poor_visibility"
  | "crosswind"
  | "damaged_surface"
  | "other";

export const HAZARD_META: Record<
  HazardType,
  { label: string; color: string; expiryH: number }
> = {
  pothole: { label: "Pothole", color: "#f59e0b", expiryH: 72 },
  construction: { label: "Road construction", color: "#f97316", expiryH: 168 },
  closure: { label: "Road closure", color: "#dc2626", expiryH: 48 },
  flood: { label: "Flooded road", color: "#0ea5e9", expiryH: 24 },
  landslide: { label: "Landslide", color: "#92400e", expiryH: 48 },
  accident: { label: "Accident", color: "#dc2626", expiryH: 4 },
  traffic: { label: "Heavy traffic", color: "#eab308", expiryH: 2 },
  fallen_tree: { label: "Fallen tree", color: "#16a34a", expiryH: 24 },
  poor_visibility: { label: "Poor visibility", color: "#64748b", expiryH: 6 },
  crosswind: { label: "Strong crosswind", color: "#6366f1", expiryH: 6 },
  damaged_surface: { label: "Damaged surface", color: "#f59e0b", expiryH: 72 },
  other: { label: "Other obstruction", color: "#64748b", expiryH: 12 },
};

export type HazardStatus = "new" | "community" | "expired";

export interface Hazard {
  id: string;
  type: HazardType;
  description: string;
  lat: number;
  lon: number;
  createdAt: number;
  expiresAt: number;
  confirms: number;
  photo?: string | null;
}

export function hazardStatus(h: Hazard, now = Date.now()): HazardStatus {
  if (now > h.expiresAt) return "expired";
  if (h.confirms >= 2) return "community";
  return "new";
}

export const STATUS_LABEL: Record<HazardStatus, string> = {
  new: "Newly reported",
  community: "Community confirmed",
  expired: "Expired / resolved",
};

export function ageLabel(createdAt: number, now = Date.now()): string {
  const min = Math.round((now - createdAt) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}
