export type RiskLevel =
  | "LOW"
  | "MODERATE"
  | "HIGH"
  | "SEVERE"
  | "NO_TRAVEL"
  | "UNKNOWN";

export interface GeoPoint {
  label: string;
  lat: number;
  lon: number;
}

export interface CheckpointWeather {
  available: boolean;
  reason?: string;
  wind_mph?: number | null;
  rain_in_hr?: number | null;
  snow_in_hr?: number | null;
  temperature_f?: number | null;
  weather_code?: number | null;
  weather_label?: string | null;
  time_utc?: string;
  wind_risk: RiskLevel;
  rain_risk: RiskLevel;
  snow_risk: RiskLevel;
  base_risk: RiskLevel;
  load_adjusted_risk: RiskLevel;
  final_risk: RiskLevel;
  no_travel: boolean;
  risk_score: number;
  risk_reasons: string[];
}

export interface ForecastMatrixEntry {
  hour_offset: number;
  time_utc: string;
  available: boolean;
  wind_mph: number | null;
  rain_in_hr: number | null;
  snow_in_hr: number | null;
  final_risk: RiskLevel;
  risk_score: number;
}

export interface Checkpoint {
  index: number;
  distance_from_origin_mi: number;
  lat: number;
  lon: number;
  travel_time_to_checkpoint_s: number;
  arrival_time: string;
  is_origin: boolean;
  is_destination: boolean;
  final_risk: RiskLevel;
  weather: CheckpointWeather;
  forecast_matrix: ForecastMatrixEntry[];
}

export interface RouteStatistics {
  total_distance_mi: number;
  total_duration_s: number;
  miles_low: number;
  miles_moderate: number;
  miles_high: number;
  miles_severe: number;
  miles_no_travel: number;
  miles_unknown: number;
  average_risk: number;
  max_risk: RiskLevel;
  has_no_travel: boolean;
  has_unknown: boolean;
  assessment_complete: boolean;
}

export interface RouteStep {
  type: string | null; // turn, roundabout, rotary, fork, merge, on ramp, …
  modifier: string | null; // left, right, slight left, sharp right, straight, …
  exit: number | null; // roundabout / rotary exit number
  name: string; // road name
  lng: number | null;
  lat: number | null;
  distance_m: number;
}

export interface Route {
  id: string;
  name: string;
  coordinates: [number, number][]; // [lon, lat]
  total_distance_mi: number;
  total_duration_s: number;
  summary_roads: string[];
  steps?: RouteStep[];
  checkpoints: Checkpoint[];
  statistics: RouteStatistics;
  eta: string;
  rank: number;
  is_recommended: boolean;
}

export interface Recommendation {
  recommended_route_id: string | null;
  all_routes_no_travel: boolean;
  any_route_safe: boolean;
  winner_contains_no_travel?: boolean;
  winner_assessment_complete?: boolean;
  headline: string;
  explanation: string;
}

export interface AnalysisResult {
  origin: GeoPoint;
  destination: GeoPoint;
  departure_datetime: string;
  load_weight_lb: number;
  sampling_interval_miles: number;
  forecast_horizon_hours: number;
  weather_data_available: boolean;
  routes: Route[];
  ranking: string[];
  recommendation: Recommendation;
}

export interface AnalyzeRequest {
  origin: string;
  destination: string;
  departure_datetime: string;
  load_weight: number;
  load_unit: "lb" | "kg";
  sampling_interval_miles: 10 | 25 | 50;
  /** Fast mode: one best route instead of 3 alternatives (used for mid-trip reroutes). */
  fast?: boolean;
}

export interface AutocompleteResult {
  label: string;
  lat: number;
  lon: number;
  type?: string;
}
