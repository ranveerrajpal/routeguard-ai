export type Section =
  | "navigation"
  | "stops"
  | "fuel"
  | "roadside"
  | "reports"
  | "safety"
  | "trips";

import type { PoiCategory } from "./poiTypes";

/** Which POI categories each section loads (empty = no POI fetch). */
export const SECTION_CATEGORIES: Record<Section, PoiCategory[]> = {
  navigation: [],
  stops: ["truck_parking", "accommodation"],
  fuel: ["fuel"],
  roadside: ["repair", "fuel"],
  reports: [],
  safety: [],
  trips: [],
};

export const POI_SECTIONS: Section[] = ["stops", "fuel", "roadside"];
