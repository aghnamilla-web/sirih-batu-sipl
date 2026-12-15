/**
 * Dashboard data (PRD 4.4): /stats for the city, the three districts and the 24 villages, plus the index
 * histogram of each district (only served per id). Everything is fetched once; the district filter then
 * slices it on the client (DB-05). No metric lives in this file (rule G-5): every number comes from
 * pipeline/04_generate_zonal_stats.py through the API.
 */
import { useQueries, useQuery } from "@tanstack/react-query";
import { getStats, queryKeys, type Histogram } from "@/lib/api";
import type { KelasId } from "@/features/shap-inspector/types";

export const KELAS_IDS: KelasId[] = [1, 2, 3, 4];

export interface Share {
  piksel: number;
  luas_ha: number;
  persen: number;
}
export interface KelasShare extends Share {
  label: string;
}
export interface FiturMeta {
  label: string;
  satuan: string;
  tipe: string;
}

/** The fields every level shares (kota, kecamatan, desa). */
export interface UnitStats {
  id: string;
  nama: string;
  piksel_valid: number;
  luas_valid_ha: number;
  kelas: Record<string, KelasShare>;
  taman_eksisting: Share;
  kandidat: Share & { definisi?: string };
  indeks: { mean: number; median: number; std: number; min: number; max: number };
  shap_mean_abs: Record<string, number>;
  shap_persen: Record<string, number>;
  faktor_dominan: { fitur: string; label: string; mean_abs_shap: number } | null;
}

export interface KpiEntry {
  id: string;
  label: string;
  nilai: number;
  satuan: string;
  sub: number;
  sub_satuan: string;
}

export interface KotaData extends UnitStats {
  fitur: Record<string, FiturMeta>;
  luas_piksel_ha: number;
  kpi: KpiEntry[];
  catatan: string;
  sumber: string;
}
export interface KecamatanItem extends UnitStats {
  luas_poligon_ha: number;
}
export interface DesaItem extends UnitStats {
  kecamatan: string;
  kecamatan_id: string;
  luas_poligon_ha: number;
  peringkat_kandidat: number;
}
interface ListData<T> {
  fitur: Record<string, FiturMeta>;
  items: T[];
}

export interface DashboardData {
  kota: KotaData;
  kotaHistogram: Histogram | null;
  kecamatan: KecamatanItem[];
  kecamatanHistogram: Record<string, Histogram | null>;
  desa: DesaItem[];
}

export function useDashboardData() {
  const kota = useQuery({
    queryKey: queryKeys.stats("kota"),
    queryFn: ({ signal }) => getStats<KotaData>("kota", undefined, signal),
    staleTime: Infinity,
  });
  const kec = useQuery({
    queryKey: queryKeys.stats("kecamatan"),
    queryFn: ({ signal }) => getStats<ListData<KecamatanItem>>("kecamatan", undefined, signal),
    staleTime: Infinity,
  });
  const desa = useQuery({
    queryKey: queryKeys.stats("desa"),
    queryFn: ({ signal }) => getStats<ListData<DesaItem>>("desa", undefined, signal),
    staleTime: Infinity,
  });
  const ids = kec.data?.data.items.map((k) => k.id) ?? [];
  const hist = useQueries({
    queries: ids.map((id) => ({
      queryKey: queryKeys.stats("kecamatan", id),
      queryFn: ({ signal }: { signal: AbortSignal }) => getStats<KecamatanItem>("kecamatan", id, signal),
      staleTime: Infinity,
    })),
  });

  const all = [kota, kec, desa, ...hist];
  const pending = all.some((q) => q.isPending);
  const error = all.find((q) => q.isError)?.error ?? null;
  const data: DashboardData | undefined =
    !pending && !error && kota.data && kec.data && desa.data
      ? {
          kota: kota.data.data,
          kotaHistogram: kota.data.histogram,
          kecamatan: kec.data.data.items,
          kecamatanHistogram: Object.fromEntries(ids.map((id, i) => [id, hist[i]?.data?.histogram ?? null])),
          desa: desa.data.data.items,
        }
      : undefined;

  return {
    data,
    pending,
    error,
    refetch: () => all.forEach((q) => q.isError && q.refetch()),
  };
}

/* ---------------------------------------------------------------- the client-side slice (DB-05) */

export interface CompositionRow {
  id: string;
  nama: string;
  piksel_valid: number;
  kelas: Record<KelasId, KelasShare>;
}

export interface ShapRow {
  fitur: string;
  label: string;
  meanAbs: number;
  persen: number;
}

export interface Scope {
  /** null = the whole city */
  kecamatanId: string | null;
  nama: string;
  kpi: KpiEntry[];
  /** rows of the composition chart: the districts for the city, the villages for a district */
  composition: { unit: "kecamatan" | "desa"; rows: CompositionRow[] };
  histogram: Histogram | null;
  shap: ShapRow[];
  desa: DesaItem[];
}

const kelasOf = (u: UnitStats) =>
  Object.fromEntries(KELAS_IDS.map((k) => [k, u.kelas[`${k}`]])) as Record<KelasId, KelasShare>;

/** The four KPI of PRD 4.4, for any unit. Labels and units follow the city's /stats kpi list. */
export function kpiFor(u: UnitStats, template: KpiEntry[]): KpiEntry[] {
  const values: Record<string, [number, number]> = {
    "wilayah-valid": [u.luas_valid_ha, u.piksel_valid],
    "taman-eksisting": [u.taman_eksisting.luas_ha, u.taman_eksisting.persen],
    "sangat-sesuai": [u.kelas["4"].luas_ha, u.kelas["4"].persen],
    kandidat: [u.kandidat.luas_ha, u.kandidat.persen],
  };
  return template.map((t) => {
    const v = values[t.id];
    return v ? { ...t, nilai: v[0], sub: v[1] } : t;
  });
}

export function shapRows(u: UnitStats, fitur: Record<string, FiturMeta>): ShapRow[] {
  return Object.keys(u.shap_mean_abs)
    .map((f) => ({ fitur: f, label: fitur[f]?.label ?? f, meanAbs: u.shap_mean_abs[f], persen: u.shap_persen[f] ?? 0 }))
    .sort((a, b) => b.meanAbs - a.meanAbs);
}

/** Everything the page draws, for the city (null) or one district. Pure: no fetch, no DOM. */
export function selectScope(d: DashboardData, kecamatanId: string | null): Scope {
  const kec = kecamatanId ? d.kecamatan.find((k) => k.id === kecamatanId) : undefined;
  if (!kec) {
    return {
      kecamatanId: null,
      nama: d.kota.nama,
      kpi: d.kota.kpi,
      composition: { unit: "kecamatan", rows: d.kecamatan.map((k) => ({ id: k.id, nama: k.nama, piksel_valid: k.piksel_valid, kelas: kelasOf(k) })) },
      histogram: d.kotaHistogram,
      shap: shapRows(d.kota, d.kota.fitur),
      desa: d.desa,
    };
  }
  const desa = d.desa.filter((x) => x.kecamatan_id === kec.id);
  return {
    kecamatanId: kec.id,
    nama: `Kecamatan ${kec.nama}`,
    kpi: kpiFor(kec, d.kota.kpi),
    composition: {
      unit: "desa",
      rows: [...desa]
        .sort((a, b) => b.kelas["4"].persen - a.kelas["4"].persen)
        .map((x) => ({ id: x.id, nama: x.nama, piksel_valid: x.piksel_valid, kelas: kelasOf(x) })),
    },
    histogram: d.kecamatanHistogram[kec.id] ?? null,
    shap: shapRows(kec, d.kota.fitur),
    desa,
  };
}
