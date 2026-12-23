export type PoiCategory = "fuel" | "truck_parking" | "accommodation" | "repair";

export interface Poi {
  id: string;
  category: PoiCategory;
  subtype: string;
  name: string;
  lat: number;
  lon: number;
  phone: string | null;
  website: string | null;
  opening_hours: string | null;
  operator: string | null;
  brand: string | null;
  truck_accessible: boolean | null;
  open_24_7: boolean | null;
  fee: string | null;
  toilets: string | null;
  diesel: boolean | null;
  stars: string | null;
  address: string | null;
  distance_m: number;
  // Added client-side:
  distanceFromRouteMi?: number | null;
}

export interface PoiResponse {
  count: number;
  radius_m: number;
  results: Poi[];
  source: string;
  disclaimer: string;
}
