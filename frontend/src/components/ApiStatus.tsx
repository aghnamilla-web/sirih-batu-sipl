import { useQuery } from "@tanstack/react-query";
import { getHealth, queryKeys, type HealthResponse } from "@/lib/api";
import { cx } from "@/lib/cx";
import { PixelCell } from "./Badge";

/**
 * The API status in the navbar (PRD 3.5): an 8 px mark and its text, never the mark alone.
 * Green: "API terhubung". Amber: the API answers but data/processed is not ready.
 * Red: the API does not answer. Slate: the first check is still running.
 * /health is polled every 30 s, and again when the window regains focus.
 */
export type ApiState = "checking" | "ok" | "not-ready" | "down";

export function useApiStatus() {
  const q = useQuery<HealthResponse>({
    queryKey: queryKeys.health,
    queryFn: ({ signal }) => getHealth(signal),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    retry: 1,
    staleTime: 10_000,
  });
  const state: ApiState = q.isPending ? "checking" : q.isError ? "down" : q.data?.status === "ok" ? "ok" : "not-ready";
  return { state, health: q.data };
}

const LABEL: Record<ApiState, string> = {
  checking: "Memeriksa API",
  ok: "API terhubung",
  "not-ready": "Data belum siap",
  down: "API terputus",
};

const CELL: Record<ApiState, string> = {
  checking: "bg-ink-faint",
  ok: "bg-status-success",
  "not-ready": "bg-status-warning",
  down: "bg-status-danger",
};

export function ApiStatus({ className, inverse = false }: { className?: string; inverse?: boolean }) {
  const { state, health } = useApiStatus();
  const title =
    state === "ok" && health?.data_version
      ? `Versi data ${health.data_version}`
      : state === "not-ready"
        ? health?.reason ?? "Jalankan make pipeline untuk mengisi data/processed."
        : undefined;
  return (
    <span role="status" aria-live="polite" title={title} className={cx(
        "inline-flex items-center gap-2 text-[length:var(--text-sm)] font-medium",
        inverse ? "text-[color:var(--color-text-inverse-muted)]" : "text-ink-muted",
        className,
      )}>
      <PixelCell className={CELL[state]} />
      <span>{LABEL[state]}</span>
    </span>
  );
}
