import { useQuery } from "@tanstack/react-query";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { getLayers, type LayerCatalog, queryKeys } from "@/lib/api";

/** The layer catalogue from the API: data-driven legend ranges (p2–p98, quantiles). */
export function useLayerCatalog() {
  return useQuery<LayerCatalog>({
    queryKey: queryKeys.layers,
    queryFn: ({ signal }) => getLayers(signal),
    staleTime: 60 * 60 * 1000,
  });
}

export interface DesaProps {
  id: string;
  NAMOBJ: string;
  WADMKC: string;
  kecamatan_id: string;
  LUAS: number;
}
export type DesaCollection = FeatureCollection<Polygon | MultiPolygon, DesaProps>;

/** The 24 villages (public/data/vector, synced from data/processed by scripts/sync-vector.mjs). */
export function useDesa() {
  return useQuery<DesaCollection>({
    queryKey: ["vector", "admin_desa"],
    queryFn: async ({ signal }) => {
      const r = await fetch("/data/vector/admin_desa.geojson", { signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
    staleTime: Infinity,
  });
}
