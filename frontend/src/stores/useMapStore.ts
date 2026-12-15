/**
 * Map state (PRD 8.1): basemap, layer visibility and opacity, the view, the legend highlight,
 * and the inspect point and panel that Phase 6 fills in.
 * The initial state comes from the URL (LY-06), then localStorage for the basemap (BM-04), then the defaults.
 */
import { create } from "zustand";
import { BASEMAP_STORAGE_KEY, type BasemapId, DEFAULT_BASEMAP, isBasemapId } from "@/config/basemaps";
import { LAYER_GROUPS, type LayerGroupId } from "@/config/layers";
import { defaultLayerStates, type LayerStates, parseUrlState, snapOpacity, type ViewState } from "@/features/map-explorer/urlState";
import type { InspectResponse } from "@/features/shap-inspector/types";

export const MAX_PINS = 3;
let clickSeq = 0;

export type PinId = 1 | 2 | 3;

/** A pinned point keeps its answer, so the compare table and the CSV need no new request (IN-11, IN-12). */
export interface PinnedPoint {
  id: PinId;
  lng: number;
  lat: number;
  data: InspectResponse;
}

/** The clicked point. `seq` tells two clicks on the same spot apart. */
export interface InspectPoint {
  lng: number;
  lat: number;
  seq: number;
}

export type RightPanel = "closed" | "inspect" | "compare";

export interface Highlight {
  layerId: string;
  value: number;
}

export interface MapState {
  basemap: BasemapId;
  layers: LayerStates;
  /** the view to apply; set from the URL at start and by "reset" (null = fit the city) */
  viewRequest: { view: ViewState | null; seq: number };
  highlight: Highlight | null;
  collapsedGroups: Record<LayerGroupId, boolean>;
  legendOpen: boolean;
  inspectPoint: InspectPoint | null;
  rightPanel: RightPanel;
  pinned: PinnedPoint[];
  /** raster sources whose tiles failed to load (EC-09) */
  tileErrors: Record<string, boolean>;
  setBasemap: (id: BasemapId) => void;
  toggleLayer: (id: string) => void;
  setVisible: (id: string, visible: boolean) => void;
  setOpacity: (id: string, opacity: number) => void;
  setHighlight: (h: Highlight | null) => void;
  toggleGroup: (id: LayerGroupId) => void;
  setLegendOpen: (open: boolean) => void;
  /** a new click opens the inspect panel; null closes it (IN-10) */
  inspectAt: (p: { lng: number; lat: number }) => void;
  closeInspect: () => void;
  setRightPanel: (p: RightPanel) => void;
  /** pin the answer for the current point; false when three are already pinned */
  pin: (data: InspectResponse) => boolean;
  unpin: (id: PinId) => void;
  setTileError: (layerId: string, failed: boolean) => void;
  reset: () => void;
}

function storedBasemap(): BasemapId | null {
  try {
    const v = globalThis.localStorage?.getItem(BASEMAP_STORAGE_KEY);
    return isBasemapId(v) ? v : null;
  } catch {
    return null;
  }
}

function storeBasemap(id: BasemapId) {
  try {
    globalThis.localStorage?.setItem(BASEMAP_STORAGE_KEY, id);
  } catch {
    /* private mode: the choice lasts for this visit */
  }
}

const noGroupsCollapsed = () => Object.fromEntries(LAYER_GROUPS.map((g) => [g.id, false])) as Record<LayerGroupId, boolean>;

export function initialMapState(search = typeof window === "undefined" ? "" : window.location.search) {
  const url = parseUrlState(search);
  return {
    basemap: url.basemap ?? storedBasemap() ?? DEFAULT_BASEMAP,
    layers: url.layers ?? defaultLayerStates(),
    viewRequest: { view: url.view ?? null, seq: 0 },
  };
}

export const useMapStore = create<MapState>((set, get) => ({
  ...initialMapState(),
  highlight: null,
  collapsedGroups: noGroupsCollapsed(),
  // folded on phones, where it would cover most of the map
  legendOpen: typeof window === "undefined" || typeof window.matchMedia !== "function" || window.matchMedia("(min-width: 640px)").matches,
  inspectPoint: null,
  rightPanel: "closed",
  pinned: [],
  tileErrors: {},
  setBasemap: (basemap) => {
    storeBasemap(basemap);
    set({ basemap });
  },
  toggleLayer: (id) => get().setVisible(id, !get().layers[id]?.visible),
  setVisible: (id, visible) =>
    set((s) => ({
      layers: { ...s.layers, [id]: { ...s.layers[id], visible } },
      highlight: !visible && s.highlight?.layerId === id ? null : s.highlight,
    })),
  setOpacity: (id, opacity) => set((s) => ({ layers: { ...s.layers, [id]: { ...s.layers[id], opacity: snapOpacity(opacity) } } })),
  setHighlight: (highlight) => set({ highlight }),
  toggleGroup: (id) => set((s) => ({ collapsedGroups: { ...s.collapsedGroups, [id]: !s.collapsedGroups[id] } })),
  setLegendOpen: (legendOpen) => set({ legendOpen }),
  inspectAt: (p) => set({ inspectPoint: { lng: p.lng, lat: p.lat, seq: ++clickSeq }, rightPanel: "inspect" }),
  closeInspect: () => set({ inspectPoint: null, rightPanel: "closed" }),
  setRightPanel: (rightPanel) => set({ rightPanel }),
  pin: (data) => {
    const { pinned } = get();
    if (pinned.length >= MAX_PINS) return false;
    const { lat, lon } = data.koordinat;
    if (pinned.some((p) => p.lat === lat && p.lng === lon)) return true;
    const id = ([1, 2, 3] as const).find((n) => !pinned.some((p) => p.id === n))!;
    set({ pinned: [...pinned, { id, lng: lon, lat, data }].sort((a, b) => a.id - b.id) });
    return true;
  },
  unpin: (id) =>
    set((s) => {
      const pinned = s.pinned.filter((p) => p.id !== id);
      return { pinned, rightPanel: s.rightPanel === "compare" && pinned.length === 0 ? "closed" : s.rightPanel };
    }),
  setTileError: (layerId, failed) =>
    set((s) => (!!s.tileErrors[layerId] === failed ? s : { tileErrors: { ...s.tileErrors, [layerId]: failed } })),
  /** LY-05: visibility, opacity, basemap and extent back to the defaults */
  reset: () => {
    storeBasemap(DEFAULT_BASEMAP);
    set((s) => ({
      basemap: DEFAULT_BASEMAP,
      layers: defaultLayerStates(),
      viewRequest: { view: null, seq: s.viewRequest.seq + 1 },
      highlight: null,
      inspectPoint: null,
      rightPanel: "closed",
    }));
  },
}));

/** Cursor position and zoom change many times a second; they live apart so only the info bar re-renders. */
interface CursorState {
  lngLat: [number, number] | null;
  zoom: number;
  setLngLat: (p: [number, number] | null) => void;
  setZoom: (z: number) => void;
}
export const useCursorStore = create<CursorState>((set) => ({
  lngLat: null,
  zoom: 12,
  setLngLat: (lngLat) => set({ lngLat }),
  setZoom: (zoom) => set({ zoom }),
}));
