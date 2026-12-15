/**
 * Metodologi data (PRD 4.5, Phase 8). Three API reads, no number in this file (rule G-5):
 *   /api/v1/model           model_card.json (pipeline/03_extract_model_artifacts.py)
 *   /api/v1/layers          manifest.json layer catalogue: unit, range, source raster (MD-03)
 *   /api/v1/stats?level=kota  kota.json: the taman share and the SHAP direction per feature (pipeline/04)
 * Everything the page shows is derived here by pure functions, so the tests can check them without a DOM.
 */
import { useQuery } from "@tanstack/react-query";
import { LAYER_BY_ID, LAYERS } from "@/config/layers";
import { defaultLayerStates, serializeUrlState, type LayerStates } from "@/features/map-explorer/urlState";
import { useLayerCatalog } from "@/features/map-explorer/data";
import { formatInt, formatNumber } from "@/lib/format";
import { getModel, getStats, queryKeys, type LayerCatalog, type LayerEntry, type ModelCard } from "@/lib/api";
import { useMapStore } from "@/stores/useMapStore";

/* ---------------------------------------------------------------- shapes */

export interface ClassReport {
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface ArchLayer {
  layer: string;
  type: string;
  output_shape: (string | number)[];
  params: number;
}

export interface ModelFeature {
  code: string;
  label: string;
  type: "kontinu" | "biner";
  unit: string;
  source?: string;
  lc_code?: number;
  status: string;
}

export interface ShapRank {
  rank: number;
  fitur: string;
  label: string;
  mean_abs_shap: number;
  pct: number;
}

export interface ModelInfoCard extends ModelCard {
  model_version: string;
  generated_at: string;
  name: string;
  input: { window_size: number; channels: number; feature_names: string[]; n_continuous: number; resolution_m: number; context_m: number };
  features: ModelFeature[];
  metrics: {
    test: { n: number; auc: number; accuracy: number; threshold: number; taman: ClassReport; background: ClassReport; macro_avg: ClassReport; weighted_avg: ClassReport };
    confusion_matrix: { tn: number; fp: number; fn: number; tp: number; labels: string[]; matrix: number[][] };
    baseline_random_forest: { auc: number; features: string; n_estimators: number; max_depth: number };
    spatial_cv: { auc_mean: number; auc_std: number; block_auc: Record<string, number>; n_blocks_valid: number; n_blocks: number };
    roc?: { fpr: number[]; tpr: number[] } | null;
  };
  samples: { taman: number; background: number; train_augmented: number; val: number; test: number };
  params: { total: number; trainable: number; non_trainable: number };
  class_weight: Record<string, number>;
  hyperparameters: {
    seed: number;
    window: number;
    stride: number;
    bg_ratio: number;
    use_augmentation: boolean;
    test_size: number;
    val_size: number;
    cv_blocks: number[];
    batch_size: number;
    epochs: number;
    learning_rate: number;
    dropout: number;
    patience: number;
  };
  architecture: ArchLayer[];
  classes: { kelas: number; label: string; min: number; max: number }[];
  global_shap: { method: string; n: number; sample: string; base_value: number; ranking: ShapRank[] };
  global_shap_grid?: { n: number; sample: string; ranking: ShapRank[] };
  limitations: string[];
}

export type Arah = "menaikkan" | "menurunkan" | "campuran" | "tidak berpengaruh";
export interface KotaMethod {
  piksel_valid: number;
  taman_eksisting: { piksel: number; luas_ha: number; persen: number };
  shap_arah?: { metode: string; fitur: Record<string, { rho: number | null; arah: Arah }> };
}

/* ---------------------------------------------------------------- data */

export function useModelInfo() {
  const model = useQuery<ModelInfoCard>({
    queryKey: queryKeys.model,
    queryFn: ({ signal }) => getModel(signal) as Promise<ModelInfoCard>,
    retry: 1,
    staleTime: 60 * 60 * 1000,
  });
  const layers = useLayerCatalog();
  // the same key as the landing page, so a visit from there costs no request
  const kota = useQuery({
    queryKey: queryKeys.stats("kota"),
    queryFn: ({ signal }) => getStats<KotaMethod>("kota", undefined, signal),
    retry: 1,
    staleTime: 60 * 60 * 1000,
    select: (r) => r.data as KotaMethod,
  });
  return {
    card: model.data,
    catalog: layers.data,
    kota: kota.data,
    pending: model.isPending || layers.isPending || kota.isPending,
    error: model.error ?? layers.error ?? kota.error,
    refetch: () => {
      if (model.isError) void model.refetch();
      if (layers.isError) void layers.refetch();
      if (kota.isError) void kota.refetch();
    },
  };
}

/* ---------------------------------------------------------------- numbers */

/** "0,921" style, the PRD's decimal comma */
export const dec = (v: number | null | undefined, d = 3) => formatNumber(v, d, "tidak tersedia");
export const pct = (share: number, d = 0) => `${formatNumber(share * 100, d)} %`;

/** The augmentation factor: augmented training patches over the training patches (all minus val and test). */
export function augmentFactor(s: ModelInfoCard["samples"]): number {
  const train = s.taman + s.background - s.val - s.test;
  return train > 0 ? Math.round(s.train_augmented / train) : NaN;
}

/** The train/val/test split in whole percent, e.g. [70, 15, 15]. */
export function splitPercent(h: ModelInfoCard["hyperparameters"]): [number, number, number] {
  const test = Math.round(h.test_size * 100);
  const val = Math.round(h.val_size * 100);
  return [100 - test - val, val, test];
}

/** The window context in metres, "450 m". */
export const contextLabel = (card: ModelInfoCard) => `${formatInt(card.input.context_m)} m`;

/* ---------------------------------------------------------------- flow diagram (MD-04) */

export interface FlowNode {
  id: string;
  lines: string[];
  /** the model itself, and the results the page reports */
  tone?: "model" | "result";
}

/**
 * The method flow of PRD 4.5 point 2, every figure filled in from the card.
 * The labels follow the PRD diagram; the arrangement is PipelineDiagram's.
 */
export function flowNodes(card: ModelInfoCard): Record<string, FlowNode> {
  const h = card.hyperparameters;
  const nCont = card.input.n_continuous;
  const nBin = card.input.channels - nCont;
  const [tr, va, te] = splitPercent(h);
  const cv = card.metrics.spatial_cv;
  const w = card.input.window_size;
  return {
    A: { id: "A", lines: [`${nCont + 1} raster X`, "+ TamanEks (Y)"] },
    B: { id: "B", lines: [`Stack ${card.input.channels} kanal`, `${nCont} kontinu + ${nBin} biner LC`] },
    C: { id: "C", lines: [`Patch ${w}×${w}`, `stride ${h.stride}`] },
    D: { id: "D", lines: ["Sampling", `Taman ${formatInt(card.samples.taman)} : BG ${formatInt(card.samples.background)}`] },
    E: { id: "E", lines: ["Split stratified", `${tr}/${va}/${te}`] },
    F: { id: "F", lines: ["StandardScaler", "(fit train, kontinu saja)"] },
    G: { id: "G", lines: [`Augmentasi ${augmentFactor(card.samples)}×`, "rotasi + flip"] },
    H: { id: "H", lines: ["2D-CNN", "class weight", "early stopping"], tone: "model" },
    I: { id: "I", lines: [`Uji Test ${te}%`, `AUC ${dec(card.metrics.test.auc)}`], tone: "result" },
    J: { id: "J", lines: [`Spatial Block CV ${h.cv_blocks.join("×")}`, `AUC ${dec(cv.auc_mean)} ± ${dec(cv.auc_std)}`], tone: "result" },
    K: { id: "K", lines: ["Sliding window", "seluruh kota"] },
    L: { id: "L", lines: [`Indeks ${dec(0, 0)}–${dec(1, 0)}`, `→ ${card.classes.length} kelas`], tone: "result" },
    M: { id: "M", lines: ["SHAP", "GradientExplainer"] },
  };
}

/** The text description of the diagram (MD-04): one sentence per step, in reading order. */
export function flowDescription(n: Record<string, FlowNode>): string[] {
  const t = (id: string) => n[id].lines.join(" ").replace(/\s+/g, " ");
  return [
    `${t("A")} ditumpuk menjadi ${t("B")}.`,
    `Dari tumpukan itu diambil ${t("C")}.`,
    `${t("D")} menyusun sampel latih.`,
    `${t("E")} membagi sampel menjadi data latih, validasi dan uji.`,
    `${t("F")} menormalkan kanal kontinu.`,
    `${t("G")} memperbanyak data latih.`,
    `Data latih melatih model ${t("H")}.`,
    `Model diuji pada dua jalur: ${t("I")}, dan ${t("J")}.`,
    `Model diterapkan dengan ${t("K")} menghasilkan ${t("L")}.`,
    `Kontribusi setiap variabel dijelaskan dengan ${t("M")}.`,
  ];
}

/* ---------------------------------------------------------------- architecture */

export interface ArchBlock {
  blok: string;
  layer: string;
  output: string;
  params: number;
}

const shape = (s: (string | number)[]) => s.filter((v) => typeof v === "number").join(" × ");

/** The kernel side, read back from a Conv2D's parameter count: params = (k * k * c_in + 1) * c_out. */
export function kernelSide(params: number, cIn: number, cOut: number): number {
  return Math.round(Math.sqrt((params / cOut - 1) / cIn));
}

const TYPE_LABEL: Record<string, string> = {
  BatchNormalization: "BatchNorm",
  MaxPooling2D: "MaxPool",
  GlobalAveragePooling2D: "GlobalAvgPool",
};

/**
 * The Keras summary folded into the blocks of PRD 4.5 point 3: each Conv2D opens a block that runs to the next
 * Conv2D or Dense, the Dense layers form the head. Parameters are summed per block.
 */
export function architectureBlocks(arch: ArchLayer[], dropout: number): ArchBlock[] {
  const blocks: { blok: string; parts: string[]; last: ArchLayer; params: number }[] = [];
  let conv = 0;
  let cIn = 0;
  for (const l of arch) {
    const out = l.output_shape;
    const cOut = Number(out[out.length - 1]);
    if (l.type === "InputLayer") {
      blocks.push({ blok: "Input", parts: ["Input"], last: l, params: l.params });
    } else if (l.type === "Conv2D") {
      conv += 1;
      const k = kernelSide(l.params, cIn, cOut);
      blocks.push({ blok: `Konv ${conv}`, parts: [`Conv2D ${cOut} (${k}×${k})`], last: l, params: l.params });
    } else if (l.type === "Dense" && blocks[blocks.length - 1]?.blok !== "Head") {
      blocks.push({ blok: "Head", parts: [`Dense ${cOut}`], last: l, params: l.params });
    } else {
      const b = blocks[blocks.length - 1];
      if (!b) continue;
      const label = l.type === "Dropout" ? `Dropout ${dec(dropout, 1)}` : l.type === "Dense" ? `Dense ${cOut}` : (TYPE_LABEL[l.type] ?? l.type);
      b.parts.push(label);
      b.last = l;
      b.params += l.params;
    }
    cIn = cOut;
  }
  return blocks.map((b) => ({ blok: b.blok, layer: b.parts.join(" → "), output: shape(b.last.output_shape), params: b.params }));
}

/* ---------------------------------------------------------------- accuracy */

/** Spatial blocks in id order; a block without an AUC (no taman in it) is listed as not valid. */
export function blockAuc(cv: ModelInfoCard["metrics"]["spatial_cv"]): { blok: number; auc: number | null }[] {
  return Array.from({ length: cv.n_blocks }, (_, i) => ({ blok: i, auc: cv.block_auc[String(i)] ?? null }));
}

export function aucRange(cv: ModelInfoCard["metrics"]["spatial_cv"]) {
  const v = Object.entries(cv.block_auc).map(([k, auc]) => ({ blok: Number(k), auc }));
  const lo = v.reduce((a, b) => (b.auc < a.auc ? b : a));
  const hi = v.reduce((a, b) => (b.auc > a.auc ? b : a));
  return { lo, hi };
}

/* ---------------------------------------------------------------- variables (MD-03, MD-05) */

export interface VariableRow {
  /** layer id in config/layers.ts (rule G-7) */
  layerId: string;
  peran: "X" | "Y";
  nama: string;
  satuan: string;
  rentang: string;
  sumber: string;
  arah: { label: string; arah: Arah | "target"; rho: number | null }[];
}

/** Decimals that suit a range: elevations in whole metres, NDVI to the hundredth. */
function rangeDecimals(min: number, max: number): number {
  const span = Math.abs(max - min);
  return span >= 100 ? 0 : span >= 10 ? 1 : 2;
}

interface RenderClass {
  value: number;
  label: string;
  model?: boolean;
}
const classesOf = (l: LayerEntry) => ((l.render as { classes?: RenderClass[] } | undefined)?.classes ?? []) as RenderClass[];
const statsOf = (l: LayerEntry) => (l.stats ?? {}) as { min?: number; max?: number; valid_pixels?: number; value_counts?: Record<string, number> };

/**
 * The variable table: the X and Y layers of config/layers.ts, each joined to its manifest entry (unit, range,
 * source raster) and to the SHAP direction of its model channel(s). Land cover is one raster and five channels.
 */
export function variableRows(card: ModelInfoCard, catalog: LayerCatalog, kota: KotaMethod | undefined): VariableRow[] {
  const byId = new Map(catalog.layers.map((l) => [l.id, l]));
  const arahOf = (code: string) => kota?.shap_arah?.fitur[code];
  const rows: VariableRow[] = [];
  for (const cfg of LAYERS.filter((l) => l.group === "x" || l.group === "y")) {
    const entry = byId.get(cfg.id);
    if (!entry) continue;
    const st = statsOf(entry);
    const base = {
      layerId: cfg.id,
      peran: cfg.group === "y" ? ("Y" as const) : ("X" as const),
      nama: entry.title,
      satuan: String(entry.unit ?? ""),
      sumber: String(entry.source ?? entry.file ?? ""),
    };
    if (cfg.group === "y") {
      const cls = classesOf(entry);
      const counts = st.value_counts ?? {};
      const label = cls.map((c) => `${c.value} = ${c.label.toLowerCase()} (${formatInt(counts[String(c.value)])} piksel)`).join(", ");
      rows.push({ ...base, rentang: label, arah: [{ label: "Variabel target", arah: "target", rho: null }] });
    } else if (typeof entry.feature === "string") {
      const code = entry.feature;
      const d = rangeDecimals(st.min ?? 0, st.max ?? 0);
      const a = arahOf(code);
      const feat = card.features.find((f) => f.code === code);
      rows.push({
        ...base,
        rentang: `${formatNumber(st.min, d)} – ${formatNumber(st.max, d)}`,
        arah: [{ label: feat?.code ?? code, arah: a?.arah ?? "campuran", rho: a?.rho ?? null }],
      });
    } else {
      // categorical X: the classes the model uses are its binary channels (lc_code in the card)
      const used = card.features.filter((f) => f.type === "biner" && classesOf(entry).some((c) => c.value === f.lc_code && c.model !== false));
      if (!used.length) continue;
      rows.push({
        ...base,
        rentang: `${used.length} kelas model, kode ${used.map((f) => f.lc_code).join(", ")}`,
        arah: used.map((f) => ({ label: f.label.replace(/^Tutupan:\s*/, ""), arah: arahOf(f.code)?.arah ?? "campuran", rho: arahOf(f.code)?.rho ?? null })),
      });
    }
  }
  // X first (catalogue order), then Y, as in PRD 5.3
  return [...rows.filter((r) => r.peran === "X"), ...rows.filter((r) => r.peran === "Y")];
}

/** The map with only this variable's raster on, the admin lines as they default (MD-05). */
export function layersForVariable(layerId: string): LayerStates {
  const s = defaultLayerStates();
  for (const l of LAYERS) if (l.source.type === "raster") s[l.id] = { ...s[l.id], visible: l.id === layerId };
  return s;
}

/** A shareable link: /peta?layers=... opens the map with the layer on, also in a new tab. */
export function variableMapHref(layerId: string): string {
  return `/peta?${serializeUrlState(layersForVariable(layerId), useMapStore.getState().basemap, null)}`;
}

/** Same-tab navigation: the map store is already alive, so set it before the route changes. */
export function prepareMapForVariable(layerId: string) {
  if (!LAYER_BY_ID[layerId]) return;
  useMapStore.setState({ layers: layersForVariable(layerId), highlight: null });
}

/* ---------------------------------------------------------------- SHAP */

/** "background=100" in the explainer description; null when the card says nothing. */
export function shapBackground(method: string): number | null {
  const m = /background\s*=\s*(\d+)/.exec(method);
  return m ? Number(m[1]) : null;
}
export function shapSamples(method: string): number | null {
  const m = /nsamples\s*=\s*(\d+)/.exec(method);
  return m ? Number(m[1]) : null;
}

/* ---------------------------------------------------------------- download */

export function downloadModelCard(card: ModelInfoCard) {
  const blob = new Blob([JSON.stringify(card, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "model_card.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
