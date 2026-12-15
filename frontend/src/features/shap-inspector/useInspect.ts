/**
 * The /inspect query for the clicked point.
 * - EC-07: the key follows the point 150 ms after the last click; the marker moves at once (IN-01).
 * - IN-07: the query consumes TanStack's AbortSignal, so a new key cancels the request in flight,
 *   and data for an older point is never returned for the new one.
 * - EC-08: 5 s timeout, one retry, then an error the panel turns into "Coba lagi".
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, getInspect, isApiError, queryKeys } from "@/lib/api";
import type { InspectPoint } from "@/stores/useMapStore";

export const INSPECT_DEBOUNCE_MS = 150;
export const INSPECT_TIMEOUT_MS = 5000;

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    if (value === null) {
      setV(value); // closing is never delayed
      return;
    }
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

export const inspectKey = (p: { lat: number; lng: number }) => ["inspect", p.lat.toFixed(6), p.lng.toFixed(6)] as const;

/** fetch one point; the caller's signal cancels it, the timer turns a silent server into an error */
export async function fetchInspect(lat: number, lng: number, signal?: AbortSignal) {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, INSPECT_TIMEOUT_MS);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    return await getInspect(lat, lng, ctrl.signal);
  } catch (e) {
    if (timedOut) throw new ApiError(0, "TIMEOUT", "Layanan inspeksi tidak merespons.");
    throw e;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export function useInspect(point: InspectPoint | null) {
  const debounced = useDebounced(point, INSPECT_DEBOUNCE_MS);
  const qc = useQueryClient();
  const settled = !!point && debounced?.seq === point.seq;

  const q = useQuery({
    queryKey: debounced ? inspectKey(debounced) : ["inspect", "none"],
    queryFn: ({ signal }) => fetchInspect(debounced!.lat, debounced!.lng, signal),
    enabled: !!debounced,
    staleTime: Infinity, // one data_version per server run
    retry: (n, err) => n < 1 && !(isApiError(err) && err.status >= 400 && err.status < 500),
    retryDelay: 400,
  });

  // EC-08: the navbar indicator checks /health again, so it turns red when the server is down
  useEffect(() => {
    if (q.isError) void qc.invalidateQueries({ queryKey: queryKeys.health });
  }, [q.isError, qc]);

  const fresh = settled && !q.isPlaceholderData;
  return {
    data: fresh ? q.data : undefined,
    error: fresh ? q.error : null,
    pending: !!point && (!settled || q.isPending || (q.isFetching && !q.data)),
    retry: () => void q.refetch(),
  };
}
