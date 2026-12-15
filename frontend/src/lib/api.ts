/**
 * Typed client for the SIRIH-BATU API (PRD 2.4.4). One function per endpoint.
 * Base URL: VITE_API_BASE_URL, set by vite.config.ts from API_BASE_URL in .env.
 * Every call takes an optional AbortSignal, which TanStack Query passes in.
 */
import type { InspectResponse, KelasId } from "@/features/shap-inspector/types";

export const API_BASE_URL: string = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000").replace(/\/+$/, "");
export const API_PREFIX = "/api/v1";

/* ---------------------------------------------------------------- types */

export type ErrorCode =
  | "INVALID_COORDINATE"
  | "INVALID_PARAMETER"
  | "DATA_NOT_READY"
  | "UNIT_NOT_FOUND"
  | "LAYER_NOT_FOUND"
  | "RATE_LIMITED"
  | "NETWORK_ERROR"
  | "UNKNOWN";

export interface HealthResponse {
  status: "ok" | "DATA_NOT_READY";
  data_version: string | null;
  model_version: string | null;
  reason?: string | null;
}

export interface LegendEntry {
  value?: number;
  label?: string;
  color?: string;
  [key: string]: unknown;
}

export interface LayerEntry {
  id: string;
  title: string;
  kind: string;
  opacity: number;
  visible: boolean;
  z_order: number;
  legend?: LegendEntry[] | null;
  tile_url?: string | null;
  [key: string]: unknown;
}

export interface LayerCatalog {
  data_version: string;
  model_version: string | null;
  layers: LayerEntry[];
}

export type StatsLevel = "kota" | "kecamatan" | "desa";

export interface Histogram {
  bins: number[];
  ambang_kelas?: number[] | null;
  counts: number[];
}

/** The body of zonal statistics follows the pipeline JSON; Phase 7 narrows it. */
export interface StatsResponse<T = Record<string, unknown>> {
  level: StatsLevel;
  id: string | null;
  data_version: string;
  data: T;
  histogram: Histogram | null;
}

/** model_card.json as served by /model (rule G-5). Phase 8 narrows the inner shapes. */
export interface ModelCard {
  data_version: string;
  [key: string]: unknown;
}

export type { InspectResponse, KelasId };

/* ---------------------------------------------------------------- errors */

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | string;
  readonly detail: unknown;

  constructor(status: number, code: ErrorCode | string, message: string, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;

/* ---------------------------------------------------------------- core */

type Query = Record<string, string | number | boolean | null | undefined>;

export function apiUrl(path: string, query?: Query): string {
  const url = new URL(`${API_BASE_URL}${API_PREFIX}${path}`);
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  return url.toString();
}

async function request<T>(path: string, opts: { query?: Query; signal?: AbortSignal; allow503?: boolean } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path, opts.query), { signal: opts.signal, headers: { Accept: "application/json" } });
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    throw new ApiError(0, "NETWORK_ERROR", "Tidak dapat menghubungi server API.");
  }

  const body: unknown = await res.json().catch(() => null);
  if (res.ok || (opts.allow503 && res.status === 503)) return body as T;

  const b = (body ?? {}) as { code?: string; message?: string; detail?: unknown };
  throw new ApiError(res.status, b.code ?? (res.status === 429 ? "RATE_LIMITED" : "UNKNOWN"), b.message ?? `Permintaan gagal (HTTP ${res.status}).`, b.detail);
}

/* ---------------------------------------------------------------- endpoints */

/** GET /health. A 503 DATA_NOT_READY is a valid answer, not an error. */
export const getHealth = (signal?: AbortSignal) => request<HealthResponse>("/health", { signal, allow503: true });

/** GET /layers: the layer catalog from manifest.json. */
export const getLayers = (signal?: AbortSignal) => request<LayerCatalog>("/layers", { signal });

/** GET /inspect?lat&lon: one pixel, its class, and its SHAP contributions. */
export const getInspect = (lat: number, lon: number, signal?: AbortSignal) =>
  request<InspectResponse>("/inspect", { query: { lat, lon }, signal });

/** GET /stats?level&id: zonal statistics for the city, a district or a village. */
export const getStats = <T = Record<string, unknown>>(level: StatsLevel = "kota", id?: string, signal?: AbortSignal) =>
  request<StatsResponse<T>>("/stats", { query: { level, id }, signal });

/** GET /model: model_card.json. */
export const getModel = (signal?: AbortSignal) => request<ModelCard>("/model", { signal });

/** The tile URL template for a layer, as MapLibre wants it. */
export const tileUrl = (layerId: string) => `${API_BASE_URL}${API_PREFIX}/tiles/${encodeURIComponent(layerId)}/{z}/{x}/{y}.png`;

/* ---------------------------------------------------------------- query keys */

export const queryKeys = {
  health: ["health"] as const,
  layers: ["layers"] as const,
  inspect: (row: number | null, col: number | null, lat: number, lon: number) => ["inspect", row ?? lat, col ?? lon] as const,
  stats: (level: StatsLevel, id?: string) => ["stats", level, id ?? null] as const,
  model: ["model"] as const,
};
