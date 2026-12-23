import type { AnalysisResult, AnalyzeRequest, AutocompleteResult } from "./types";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "") ||
  "http://localhost:8000/api";

export class ApiError extends Error {
  status: number;
  detail?: unknown;
  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

async function handle<T>(resp: Response): Promise<T> {
  const text = await resp.text();
  const data = text ? JSON.parse(text) : null;
  if (!resp.ok) {
    const msg =
      (data && (data.error || data.detail)) ||
      `Request failed (${resp.status})`;
    throw new ApiError(msg, resp.status, data?.fields || data?.detail);
  }
  return data as T;
}

export async function analyzeRoutes(
  req: AnalyzeRequest,
  signal?: AbortSignal
): Promise<AnalysisResult> {
  const resp = await fetch(`${API_BASE}/routes/analyze/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
    signal,
  });
  return handle<AnalysisResult>(resp);
}

export async function autocomplete(
  q: string,
  signal?: AbortSignal
): Promise<AutocompleteResult[]> {
  if (q.trim().length < 3) return [];
  const resp = await fetch(
    `${API_BASE}/geocode/autocomplete/?q=${encodeURIComponent(q)}`,
    { signal }
  );
  const data = await handle<{ results: AutocompleteResult[] }>(resp);
  return data.results;
}

export async function checkHealth(): Promise<boolean> {
  try {
    const resp = await fetch(`${API_BASE}/health/`);
    return resp.ok;
  } catch {
    return false;
  }
}
