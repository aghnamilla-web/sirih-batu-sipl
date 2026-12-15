/**
 * The layer catalogue (PRD 4.3.3, 5.1, 5.2). The one source of order for the sidebar, the legend and the map
 * (rule G-7). Colours are token names (rule G-6); the tiles themselves are coloured by the API from the same
 * values in manifest.json, and tests/palette.test.ts checks that the two agree.
 * Values that depend on the data (p2–p98 stretch, quantile breaks) come from /api/v1/layers at run time.
 */
export type LayerGroupId = "admin" | "model" | "y" | "x";
export type LayerKind = "vector-line" | "raster-categorical" | "raster-continuous";

export interface LegendClass {
  value: number;
  label: string;
  color: string; // CSS custom property name
  range?: string;
}

export type LegendSpec =
  | { type: "line"; color: string; dashed?: boolean; width: number; label: string }
  | { type: "categorical"; classes: LegendClass[]; note?: string; highlightable?: boolean }
  /** continuous gradient; min/max fixed here or taken from the API ("data") */
  | { type: "gradient"; colors: string[]; min: number | "data"; max: number | "data"; unit: string; digits: number; note?: string }
  /** fixed or data-driven classes shown as a stepped bar */
  | { type: "steps"; colors: string[]; breaks: number[] | "data"; unit: string; digits: number; note?: string };

export interface LayerConfig {
  id: string;
  group: LayerGroupId;
  title: string;
  kind: LayerKind;
  source: { type: "geojson"; url: string } | { type: "raster"; layerId: string };
  zIndex: number; // larger = higher
  defaultVisible: boolean;
  defaultOpacity: number; // 0–1
  inspectable: boolean;
  legend: LegendSpec;
  /** admin layers: the label attribute and the zoom it appears from */
  label?: { field: string; minzoom: number; maxzoom?: number; uppercase?: boolean };
}

export const LAYER_GROUPS = [
  { id: "admin", title: "Batas Administrasi" },
  { id: "model", title: "Hasil Pemodelan" },
  { id: "y", title: "Variabel Y" },
  { id: "x", title: "Variabel X" },
] as const;

const ramp = (name: string) => [0, 1, 2, 3, 4].map((i) => `--ramp-${name}-${i}`);

export const KELAS_CLASSES: LegendClass[] = [
  { value: 4, label: "Sangat Sesuai", color: "--class-4", range: "≥ 0,75" },
  { value: 3, label: "Cukup Sesuai", color: "--class-3", range: "0,50 – < 0,75" },
  { value: 2, label: "Kurang Sesuai", color: "--class-2", range: "0,25 – < 0,50" },
  { value: 1, label: "Tidak Sesuai", color: "--class-1", range: "< 0,25" },
];

export const LANDCOVER_CLASSES: LegendClass[] = [
  { value: 2, label: "Pohon", color: "--lc-2" },
  { value: 5, label: "Pertanian", color: "--lc-5" },
  { value: 7, label: "Area terbangun", color: "--lc-7" },
  { value: 8, label: "Lahan terbuka", color: "--lc-8" },
  { value: 11, label: "Padang rumput/semak", color: "--lc-11" },
  { value: 1, label: "Air", color: "--lc-1" },
  { value: 4, label: "Vegetasi tergenang", color: "--lc-4" },
  { value: 9, label: "Salju/es", color: "--lc-9" },
  { value: 10, label: "Awan", color: "--lc-10" },
];

export const LAYERS: LayerConfig[] = [
  {
    id: "admin-kecamatan", group: "admin", title: "Batas Kecamatan", kind: "vector-line",
    source: { type: "geojson", url: "/data/vector/admin_kecamatan.geojson" },
    zIndex: 110, defaultVisible: true, defaultOpacity: 1.0, inspectable: false,
    legend: { type: "line", color: "--map-admin-line", width: 2, label: "Batas kecamatan" },
    label: { field: "WADMKC", minzoom: 10, maxzoom: 12, uppercase: true },
  },
  {
    id: "admin-desa", group: "admin", title: "Batas Desa/Kelurahan", kind: "vector-line",
    source: { type: "geojson", url: "/data/vector/admin_desa.geojson" },
    zIndex: 100, defaultVisible: true, defaultOpacity: 0.8, inspectable: false,
    legend: { type: "line", color: "--map-desa-line", width: 1, dashed: true, label: "Batas desa/kelurahan" },
    label: { field: "NAMOBJ", minzoom: 12 },
  },
  {
    id: "cnn-kelas", group: "model", title: "Kesesuaian Lokasi Taman", kind: "raster-categorical",
    source: { type: "raster", layerId: "cnn-kelas" },
    zIndex: 90, defaultVisible: true, defaultOpacity: 0.72, inspectable: true,
    legend: { type: "categorical", classes: KELAS_CLASSES, note: "Makin gelap = makin sesuai untuk taman baru", highlightable: true },
  },
  {
    id: "cnn-indeks", group: "model", title: "Indeks Probabilitas Kesesuaian", kind: "raster-continuous",
    source: { type: "raster", layerId: "cnn-indeks" },
    zIndex: 80, defaultVisible: false, defaultOpacity: 0.72, inspectable: true,
    legend: { type: "gradient", colors: ramp("indeks"), min: 0, max: 1, unit: "indeks", digits: 2 },
  },
  {
    id: "y-taman", group: "y", title: "Sebaran Taman Eksisting", kind: "raster-categorical",
    source: { type: "raster", layerId: "y-taman" },
    zIndex: 70, defaultVisible: false, defaultOpacity: 1.0, inspectable: false,
    legend: { type: "categorical", classes: [{ value: 1, label: "Taman Eksisting", color: "--taman-fill" }] },
  },
  {
    id: "x-elevasi", group: "x", title: "Elevasi", kind: "raster-continuous",
    source: { type: "raster", layerId: "x-elevasi" },
    zIndex: 60, defaultVisible: false, defaultOpacity: 0.7, inspectable: false,
    legend: { type: "gradient", colors: ramp("elevasi"), min: "data", max: "data", unit: "mdpl", digits: 0, note: "Rentang persentil 2–98" },
  },
  {
    id: "x-slope", group: "x", title: "Kemiringan Lereng", kind: "raster-continuous",
    source: { type: "raster", layerId: "x-slope" },
    zIndex: 55, defaultVisible: false, defaultOpacity: 0.7, inspectable: false,
    legend: { type: "steps", colors: ramp("slope"), breaks: [0, 8, 15, 25, 40], unit: "°", digits: 0 },
  },
  {
    id: "x-landcover", group: "x", title: "Tutupan Lahan", kind: "raster-categorical",
    source: { type: "raster", layerId: "x-landcover" },
    zIndex: 50, defaultVisible: false, defaultOpacity: 0.7, inspectable: false,
    legend: { type: "categorical", classes: LANDCOVER_CLASSES, note: "Kelas tutupan lahan ESRI", highlightable: true },
  },
  {
    id: "x-ndvi", group: "x", title: "NDVI", kind: "raster-continuous",
    source: { type: "raster", layerId: "x-ndvi" },
    zIndex: 45, defaultVisible: false, defaultOpacity: 0.7, inspectable: false,
    legend: { type: "gradient", colors: ramp("ndvi"), min: 0, max: 0.55, unit: "indeks", digits: 2 },
  },
  {
    id: "x-pd", group: "x", title: "Kepadatan Penduduk", kind: "raster-continuous",
    source: { type: "raster", layerId: "x-pd" },
    zIndex: 40, defaultVisible: false, defaultOpacity: 0.7, inspectable: false,
    legend: { type: "steps", colors: ramp("pd"), breaks: "data", unit: "jiwa/ha", digits: 1, note: "Kelas kuantil, data sangat miring" },
  },
  {
    id: "x-rd", group: "x", title: "Jarak ke Jaringan Jalan", kind: "raster-continuous",
    source: { type: "raster", layerId: "x-rd" },
    zIndex: 35, defaultVisible: false, defaultOpacity: 0.7, inspectable: false,
    legend: { type: "steps", colors: ramp("rd"), breaks: [0, 100, 250, 500, 1000], unit: "m", digits: 0 },
  },
];

export const LAYER_BY_ID: Record<string, LayerConfig> = Object.fromEntries(LAYERS.map((l) => [l.id, l]));

/** Sidebar and legend order: by group, then by zIndex high → low (= top → bottom on the map). */
export function layersInGroup(group: LayerGroupId): LayerConfig[] {
  return LAYERS.filter((l) => l.group === group).sort((a, b) => b.zIndex - a.zIndex);
}

export const INSPECT_TRIGGER_LAYERS = LAYERS.filter((l) => l.inspectable).map((l) => l.id);
