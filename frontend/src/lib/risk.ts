import type { RiskLevel } from "./types";

export const RISK_COLORS: Record<RiskLevel, string> = {
  // Clear / low-risk navigation glows neon light blue (brand route colour).
  LOW: "#38bdf8",
  MODERATE: "#eab308",
  HIGH: "#f97316",
  SEVERE: "#dc2626",
  NO_TRAVEL: "#7f1d1d",
  UNKNOWN: "#64748b",
};

export const RISK_LABELS: Record<RiskLevel, string> = {
  LOW: "Low",
  MODERATE: "Moderate",
  HIGH: "High",
  SEVERE: "Severe",
  NO_TRAVEL: "No Travel",
  UNKNOWN: "Unknown",
};

// Tailwind-friendly background/text classes for badges.
export const RISK_BADGE: Record<RiskLevel, string> = {
  LOW: "bg-sky-100 text-sky-800 border-sky-200",
  MODERATE: "bg-yellow-100 text-yellow-800 border-yellow-200",
  HIGH: "bg-orange-100 text-orange-800 border-orange-200",
  SEVERE: "bg-red-100 text-red-700 border-red-200",
  NO_TRAVEL: "bg-red-950 text-red-50 border-red-900",
  UNKNOWN: "bg-slate-100 text-slate-700 border-slate-200",
};

export const RISK_ORDER: RiskLevel[] = [
  "LOW",
  "MODERATE",
  "HIGH",
  "SEVERE",
  "NO_TRAVEL",
];
