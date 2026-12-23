// POI marker colours. Kept in a maplibre-free module so components that only
// need the colours don't pull the (large) map library into the main bundle.
export const POI_COLORS: Record<string, string> = {
  fuel: "#0ea5e9",
  truck_parking: "#6366f1",
  accommodation: "#a855f7",
  repair: "#f59e0b",
};
