/**
 * Puts the thematic layers on a MapLibre map from the store state. Idempotent: it runs after every state
 * change and again on `style.load` after a basemap swap, which drops every source the app added (BM-02).
 *
 * Order (LY-03, BM-05): every thematic layer sits below the basemap's first symbol layer, in zIndex order,
 * so street and place names stay readable; the admin labels are the only app layers above them.
 */
import type { Map as MlMap, RasterTileSource, GeoJSONSource, LayerSpecification } from "maplibre-gl";
import { type BasemapId } from "@/config/basemaps";
import { type LayerConfig, LAYERS } from "@/config/layers";
import { MIN_ZOOM, RASTER_MAX_SOURCE_ZOOM } from "@/config/map";
import { tileUrl } from "@/lib/api";
import type { Highlight } from "@/stores/useMapStore";
import type { LayerStates } from "./urlState";

/** The font stacks OpenFreeMap serves glyphs for (the app's own faces have no map glyphs). */
const FONT_BOLD = ["Noto Sans Bold"];
const FONT_REGULAR = ["Noto Sans Regular"];

/** A token's value, resolved (custom properties compute with their var() references substituted). */
export function cssVar(name: string, el: Element = document.documentElement): string {
  return getComputedStyle(el).getPropertyValue(name).trim();
}

const absolute = (path: string) => new URL(path, window.location.origin).href;

export function rasterTileTemplate(layerId: string, basemap: BasemapId, highlight: number | null): string {
  const q = new URLSearchParams();
  if (basemap === "dark") q.set("theme", "dark");
  if (highlight != null) q.set("highlight", String(highlight));
  const s = q.toString();
  return tileUrl(layerId) + (s ? `?${s}` : "");
}

/** The map layer ids an app layer owns, bottom → top within it. */
export function mapLayerIds(l: LayerConfig): string[] {
  if (l.kind !== "vector-line") return [l.id];
  return [`${l.id}-fill`, `${l.id}-line`];
}
export const labelLayerId = (l: LayerConfig) => `${l.id}-label`;

/** Bottom → top order of all app layers below the basemap labels (LY-03). */
export function renderOrder(): string[] {
  return [...LAYERS].sort((a, b) => a.zIndex - b.zIndex).flatMap(mapLayerIds);
}

/** The basemap's first symbol layer, the insertion point for thematic layers (BM-05). */
export function firstSymbolLayerId(map: MlMap): string | undefined {
  const ours = new Set(LAYERS.flatMap((l) => [...mapLayerIds(l), labelLayerId(l)]));
  return map.getStyle().layers?.find((l) => l.type === "symbol" && !ours.has(l.id))?.id;
}

/** The tile template each raster source was last given, per map (a source's own `tiles` is not a reliable mirror). */
const appliedTiles = new WeakMap<MlMap, Map<string, string>>();
function tilesFor(map: MlMap) {
  let m = appliedTiles.get(map);
  if (!m) appliedTiles.set(map, (m = new Map()));
  return m;
}

function addLayerFor(map: MlMap, l: LayerConfig, basemap: BasemapId, highlight: Highlight | null) {
  if (!map.getSource(l.id)) {
    if (l.source.type === "geojson") {
      map.addSource(l.id, { type: "geojson", data: absolute(l.source.url), promoteId: "id" });
    } else {
      const hl = highlight?.layerId === l.id ? highlight.value : null;
      const template = rasterTileTemplate(l.source.layerId, basemap, hl);
      tilesFor(map).set(l.id, template);
      map.addSource(l.id, {
        type: "raster",
        tiles: [template],
        tileSize: 256,
        minzoom: MIN_ZOOM,
        maxzoom: RASTER_MAX_SOURCE_ZOOM,
        attribution: "Data penelitian SIRIH-BATU",
      });
    }
  }
  const specs: LayerSpecification[] = [];
  if (l.kind === "vector-line") {
    const isKec = l.id === "admin-kecamatan";
    specs.push({
      id: `${l.id}-fill`, type: "fill", source: l.id,
      paint: { "fill-color": cssVar("--map-desa-hover"), "fill-opacity": isKec ? 0 : ["case", ["boolean", ["feature-state", "hover"], false], 0.08, 0] },
    });
    specs.push({
      id: `${l.id}-line`, type: "line", source: l.id,
      layout: { "line-join": "round" },
      paint: isKec
        ? { "line-color": cssVar("--map-admin-line"), "line-width": ["step", ["zoom"], 2, 12, 2.5] }
        : { "line-color": cssVar("--map-desa-line"), "line-width": 0.8, "line-dasharray": [2, 2] },
    });
  } else {
    // LY-02 / step 8: nearest for every raster, opacity changes are paint-only (no tile refetch)
    specs.push({ id: l.id, type: "raster", source: l.id, paint: { "raster-resampling": "nearest", "raster-fade-duration": 0 } });
  }
  for (const spec of specs) if (!map.getLayer(spec.id)) map.addLayer(spec);

  if (l.label && !map.getLayer(labelLayerId(l))) {
    const isKec = l.id === "admin-kecamatan";
    map.addLayer({
      id: labelLayerId(l), type: "symbol", source: l.id,
      minzoom: l.label.minzoom, ...(l.label.maxzoom ? { maxzoom: l.label.maxzoom } : {}),
      layout: {
        "text-field": l.label.uppercase ? ["upcase", ["get", l.label.field]] : ["get", l.label.field],
        "text-font": isKec ? FONT_BOLD : FONT_REGULAR,
        "text-size": isKec ? 12 : 11,
        "text-letter-spacing": 0,
        "symbol-placement": "point",
        "text-max-width": 8,
      },
      paint: {
        "text-color": cssVar("--map-label-text"),
        "text-halo-color": cssVar("--map-label-halo"),
        "text-halo-width": isKec ? 1.5 : 1.2,
      },
    });
  }
}

export interface SyncInput {
  layers: LayerStates;
  basemap: BasemapId;
  highlight: Highlight | null;
}

/** Bring the map in line with the state. Call only after `style.load` (MapCanvas keeps that flag). */
export function syncLayers(map: MlMap, { layers, basemap, highlight }: SyncInput) {
  for (const l of LAYERS) addLayerFor(map, l, basemap, highlight);

  // order: each app layer, lowest zIndex first, moved just below the basemap's labels
  const before = firstSymbolLayerId(map);
  for (const id of renderOrder()) if (map.getLayer(id)) map.moveLayer(id, before);
  for (const l of LAYERS) if (l.label && map.getLayer(labelLayerId(l))) map.moveLayer(labelLayerId(l));

  for (const l of LAYERS) {
    const st = layers[l.id] ?? { visible: l.defaultVisible, opacity: l.defaultOpacity };
    const vis = st.visible ? "visible" : "none";
    for (const id of [...mapLayerIds(l), labelLayerId(l)]) {
      if (!map.getLayer(id)) continue;
      map.setLayoutProperty(id, "visibility", vis);
    }
    if (l.kind === "vector-line") {
      map.setPaintProperty(`${l.id}-line`, "line-opacity", st.opacity);
      map.setPaintProperty(`${l.id}-line`, "line-color", cssVar(l.id === "admin-kecamatan" ? "--map-admin-line" : "--map-desa-line"));
      if (l.label) {
        map.setPaintProperty(labelLayerId(l), "text-opacity", st.opacity);
        map.setPaintProperty(labelLayerId(l), "text-color", cssVar("--map-label-text"));
        map.setPaintProperty(labelLayerId(l), "text-halo-color", cssVar("--map-label-halo"));
      }
    } else {
      map.setPaintProperty(l.id, "raster-opacity", st.opacity);
      // only a visible layer refetches; a hidden one picks up the new template when it is shown again
      const src = map.getSource(l.id) as RasterTileSource | undefined;
      const want = rasterTileTemplate((l.source as { layerId: string }).layerId, basemap, highlight?.layerId === l.id ? highlight.value : null);
      const applied = tilesFor(map);
      if (src && st.visible && applied.get(l.id) !== want) {
        applied.set(l.id, want);
        src.setTiles([want]);
      }
    }
  }
}

/** Hover wash on the village under the pointer (PRD 5.2.1: the primary green at 8 %, token --map-desa-hover). */
export function bindDesaHover(map: MlMap) {
  let hovered: string | number | undefined;
  const clear = () => {
    if (hovered !== undefined && map.getSource("admin-desa")) map.setFeatureState({ source: "admin-desa", id: hovered }, { hover: false });
    hovered = undefined;
  };
  map.on("mousemove", "admin-desa-fill", (e) => {
    const id = e.features?.[0]?.id;
    if (id === hovered) return;
    clear();
    hovered = id;
    if (id !== undefined) map.setFeatureState({ source: "admin-desa", id }, { hover: true });
  });
  map.on("mouseleave", "admin-desa-fill", clear);
}

export type { GeoJSONSource };
