/**
 * Landing data: the narrow slices of /model and /stats?level=kota the page reads.
 * Shapes follow pipeline/03_extract_model_artifacts.py (model_card.json) and
 * pipeline/04_generate_zonal_stats.py (kota.json). No metric lives in this file (rule G-5).
 */
import { useQuery } from "@tanstack/react-query";
import { getModel, getStats, queryKeys, type ModelCard } from "@/lib/api";
import type { KelasId } from "@/features/shap-inspector/types";

interface ClassReport { precision: number; recall: number; f1: number; support: number }

export interface LandingModelCard extends ModelCard {
  input?: { context_m?: number; resolution_m?: number; window_size?: number };
  metrics: {
    test: { n: number; auc: number; accuracy: number; threshold: number; taman: ClassReport; background: ClassReport };
    baseline_random_forest: { auc: number };
    spatial_cv: { auc_mean: number; auc_std: number; n_blocks_valid: number; n_blocks: number };
  };
}

interface AreaShare { piksel: number; luas_ha: number; persen: number }
export interface KotaStats {
  piksel_valid: number;
  luas_valid_ha: number;
  kelas: Record<`${KelasId}`, AreaShare & { label: string }>;
  taman_eksisting: AreaShare;
  kandidat: AreaShare & { definisi: string };
}

/** The six LP-04 figures, picked out of the card. Undefined fields mean the card is missing them. */
export function pickAccuracy(card: LandingModelCard) {
  const m = card.metrics;
  return {
    auc: m?.test?.auc,
    rfAuc: m?.baseline_random_forest?.auc,
    accuracy: m?.test?.accuracy,
    threshold: m?.test?.threshold,
    recallTaman: m?.test?.taman?.recall,
    f1Taman: m?.test?.taman?.f1,
    cvMean: m?.spatial_cv?.auc_mean,
    cvStd: m?.spatial_cv?.auc_std,
    cvBlocks: m?.spatial_cv?.n_blocks_valid,
    n: m?.test?.n,
  };
}

export function useModelCard() {
  return useQuery<LandingModelCard>({
    queryKey: queryKeys.model,
    queryFn: ({ signal }) => getModel(signal) as Promise<LandingModelCard>,
    retry: 1,
    staleTime: 60 * 60 * 1000,
  });
}

export function useKotaStats() {
  return useQuery({
    queryKey: queryKeys.stats("kota"),
    queryFn: ({ signal }) => getStats<KotaStats>("kota", undefined, signal),
    retry: 1,
    staleTime: 60 * 60 * 1000,
    select: (r) => r.data,
  });
}
