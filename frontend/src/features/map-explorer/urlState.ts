/**
 * Map view <-> URL query (LY-06): ?layers=cnn-kelas:72,admin-desa:80&bm=positron&z=12.5&c=112.53,-7.84
 * `layers` lists the visible layers with their opacity in %; a layer not listed is hidden.
 * Unknown ids and malformed parts are ignored, so a hand-edited link never breaks the page.
 */
import { BASEMAPS, type BasemapId, isBasemapId } from "@/config/basemaps";
import { LAYER_BY_ID, LAYERS } from "@/config/layers";
import { MAX_ZOOM, MIN_ZOOM } from "@/config/map";

export interface LayerState {
  visible: boolean;
  opacity: number; // 0–1
}
export type LayerStates = Record<string, LayerState>;

export interface ViewState {
  zoom: number;
  center: [lng: number, lat: number];
}

export interface UrlState {
  layers?: LayerStates;
  basemap?: BasemapId;
  view?: ViewState;
}

export function defaultLayerStates(): LayerStates {
  return Object.fromEntries(LAYERS.map((l) => [l.id, { visible: l.defaultVisible, opacity: l.defaultOpacity }]));
}

/** opacity snapped to the slider's 5 % steps */
export function snapOpacity(v: number): number {
  return Math.min(1, Math.max(0, Math.round(v * 20) / 20));
}

export function parseUrlState(search: string): UrlState {
  const q = new URLSearchParams(search);
  const out: UrlState = {};

  const raw = q.get("layers");
  if (raw != null) {
    const layers = Object.fromEntries(LAYERS.map((l) => [l.id, { visible: false, opacity: l.defaultOpacity }])) as LayerStates;
    for (const part of raw.split(",")) {
      const [id, pct] = part.split(":");
      if (!id || !LAYER_BY_ID[id]) continue;
      const n = pct === undefined ? NaN : Number(pct);
      // whole percent, not the slider's 5 % grid: defaults such as 72 % must survive a reload
      layers[id] = { visible: true, opacity: Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) / 100 : LAYER_BY_ID[id].defaultOpacity };
    }
    out.layers = layers;
  }

  const bm = q.get("bm");
  if (isBasemapId(bm)) out.basemap = bm;

  const z = Number(q.get("z"));
  const c = (q.get("c") ?? "").split(",").map(Number);
  if (q.has("z") && Number.isFinite(z) && c.length === 2 && c.every(Number.isFinite) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90) {
    out.view = { zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)), center: [c[0], c[1]] };
  }
  return out;
}

/** The query string for a state, layers listed in catalogue order (top of the map first). */
export function serializeUrlState(layers: LayerStates, basemap: BasemapId, view: ViewState | null): string {
  const q = new URLSearchParams();
  const visible = [...LAYERS]
    .sort((a, b) => b.zIndex - a.zIndex)
    .filter((l) => layers[l.id]?.visible)
    .map((l) => `${l.id}:${Math.round(layers[l.id].opacity * 100)}`);
  q.set("layers", visible.join(","));
  q.set("bm", BASEMAPS.some((b) => b.id === basemap) ? basemap : "positron");
  if (view) {
    q.set("z", view.zoom.toFixed(1));
    q.set("c", `${view.center[0].toFixed(4)},${view.center[1].toFixed(4)}`);
  }
  // keep ":" and "," readable in the address bar
  return q.toString().replace(/%3A/g, ":").replace(/%2C/g, ",");
}
