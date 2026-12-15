import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import maplibregl, { type IControl, type Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { basemapById } from "@/config/basemaps";
import { FIT_PADDING, KOTA_BOUNDS, MAX_ZOOM, MIN_ZOOM, clampToBounds } from "@/config/map";
import { LAYER_BY_ID } from "@/config/layers";
import { useCursorStore, useMapStore } from "@/stores/useMapStore";
import { bindDesaHover, syncLayers } from "./mapLayers";
import { NO_WEBGL, webglSupported } from "./webgl";
import { serializeUrlState, type ViewState } from "./urlState";

/**
 * The MapLibre canvas (PRD 4.3). It owns the map instance; everything else talks to it through the store.
 * Basemap change: setStyle, then every thematic layer is put back on `style.load` (BM-02).
 */
const LOCALE = {
  "NavigationControl.ZoomIn": "Perbesar",
  "NavigationControl.ZoomOut": "Perkecil",
  "NavigationControl.ResetBearing": "Kembalikan arah ke utara",
  "FullscreenControl.Enter": "Layar penuh",
  "FullscreenControl.Exit": "Keluar dari layar penuh",
  "AttributionControl.ToggleAttribution": "Tampilkan atribusi",
  "AttributionControl.MapFeedback": "Masukan peta",
  "ScaleControl.Meters": "m",
  "ScaleControl.Kilometers": "km",
  "Map.Title": "Peta",
};

/** MI-05: "⌂ Kota Batu", fit the whole city. */
class HomeControl implements IControl {
  private el?: HTMLDivElement;
  onAdd(map: MlMap) {
    this.el = document.createElement("div");
    this.el.className = "maplibregl-ctrl maplibregl-ctrl-group";
    const b = document.createElement("button");
    b.type = "button";
    b.title = "Kota Batu";
    b.setAttribute("aria-label", "Tampilkan seluruh Kota Batu");
    b.innerHTML =
      '<svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" style="margin:auto;display:block"><path d="M3.5 9 10 3.5 16.5 9v7.5h-4.25v-4.5h-4.5v4.5H3.5z"/></svg>';
    b.addEventListener("click", () => fitCity(map));
    this.el.appendChild(b);
    return this.el;
  }
  onRemove() {
    this.el?.remove();
  }
}

export function fitCity(map: MlMap, animate = true) {
  map.fitBounds(KOTA_BOUNDS, { padding: FIT_PADDING, animate });
}

function applyView(map: MlMap, view: ViewState | null) {
  if (view) map.jumpTo({ center: view.center, zoom: view.zoom });
  else fitCity(map);
}

const pickSync = () => {
  const s = useMapStore.getState();
  return { layers: s.layers, basemap: s.basemap, highlight: s.highlight };
};

export function MapCanvas({ onMap }: { onMap: (map: MlMap | null) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [gl] = useState(webglSupported);

  useEffect(() => {
    if (!host.current || !gl) return;
    const root = document.documentElement;
    const start = useMapStore.getState();
    root.dataset.basemap = start.basemap;

    const map = new maplibregl.Map({
      container: host.current,
      style: basemapById(start.basemap).style,
      ...(start.viewRequest.view
        ? { center: start.viewRequest.view.center, zoom: start.viewRequest.view.zoom }
        : { bounds: KOTA_BOUNDS, fitBoundsOptions: { padding: FIT_PADDING } }),
      // no maxBounds: it would stop zoom-out near z 10.6. The centre is held near Kota Batu below (MI-07).
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      attributionControl: { compact: true },
      locale: LOCALE,
      fadeDuration: 0,
    });

    // MI-07: the centre cannot leave Kota Batu plus 10 km, at any zoom
    const holdCentre = () => {
      const c = map.getCenter();
      const [lng, lat] = clampToBounds([c.lng, c.lat]);
      if (lng !== c.lng || lat !== c.lat) map.setCenter([lng, lat]);
    };
    holdCentre();
    map.on("move", holdCentre);

    map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: false }), "top-right");
    map.addControl(new maplibregl.FullscreenControl({ container: host.current.parentElement ?? undefined }), "top-right");
    map.addControl(new HomeControl(), "top-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric", maxWidth: 120 }), "bottom-left");
    map.getCanvas().setAttribute("aria-label", "Peta kesesuaian lokasi taman Kota Batu");
    // MapLibre opens the compact attribution on load; on a phone it would cover the legend, so it starts as the (i) button
    map.once("load", () => {
      if (host.current && host.current.clientWidth < 640) {
        host.current.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      }
    });

    let ready = false;
    let basemap = start.basemap;
    map.on("style.load", () => {
      ready = true;
      syncLayers(map, pickSync());
    });
    // EC-09: a raster whose tiles fail is marked in the sidebar; the rest of the map keeps working.
    // Tiles outside the data come back as transparent PNGs, so any failure here is real.
    map.on("error", (e: { error?: Error; sourceId?: string; tile?: unknown }) => {
      if (e.error?.name === "AbortError") return;
      if (e.sourceId && e.tile && LAYER_BY_ID[e.sourceId]) {
        useMapStore.getState().setTileError(e.sourceId, true);
        return;
      }
      console.error(e.error ?? e);
    });
    bindDesaHover(map);

    // cursor coordinates (MI-02: throttled to ≤ 60 ms) and zoom (MI-04). The throttle keeps the trailing
    // position too, so the bar always ends on where the pointer stopped.
    const cursor = useCursorStore.getState();
    let last = 0;
    let pending: [number, number] | null = null;
    let trail = 0;
    const flush = () => {
      trail = 0;
      last = performance.now();
      if (pending) cursor.setLngLat(pending);
      pending = null;
    };
    map.on("mousemove", (e) => {
      pending = [e.lngLat.lng, e.lngLat.lat];
      const wait = 50 - (performance.now() - last);
      if (wait <= 0) {
        window.clearTimeout(trail);
        flush();
      } else if (!trail) {
        trail = window.setTimeout(flush, wait);
      }
    });
    map.on("mouseout", () => {
      window.clearTimeout(trail);
      trail = 0;
      pending = null;
      cursor.setLngLat(null);
    });
    cursor.setZoom(map.getZoom());
    map.on("zoom", () => cursor.setZoom(map.getZoom()));

    // URL sync (LY-06), only while this page is open
    let urlTimer = 0;
    const writeUrl = () => {
      window.clearTimeout(urlTimer);
      urlTimer = window.setTimeout(() => {
        if (window.location.pathname !== "/peta") return;
        const s = useMapStore.getState();
        const c = map.getCenter();
        const qs = serializeUrlState(s.layers, s.basemap, { zoom: map.getZoom(), center: [c.lng, c.lat] });
        window.history.replaceState(window.history.state, "", `${window.location.pathname}?${qs}${window.location.hash}`);
      }, 250);
    };
    map.on("moveend", writeUrl);
    map.once("load", writeUrl);

    const unsub = useMapStore.subscribe((s, prev) => {
      if (s.basemap !== basemap) {
        basemap = s.basemap;
        root.dataset.basemap = s.basemap; // BM-03: the admin line tokens switch with this attribute
        ready = false;
        map.setStyle(basemapById(s.basemap).style, { diff: false });
      } else if (ready && (s.layers !== prev.layers || s.highlight !== prev.highlight)) {
        syncLayers(map, pickSync());
      }
      if (s.viewRequest !== prev.viewRequest) applyView(map, s.viewRequest.view);
      if (s.layers !== prev.layers || s.basemap !== prev.basemap) writeUrl();
    });

    onMap(map);
    if (import.meta.env.DEV) (window as unknown as { __sirihMap?: MlMap }).__sirihMap = map;
    return () => {
      unsub();
      window.clearTimeout(urlTimer);
      onMap(null);
      map.remove();
      delete root.dataset.basemap;
      cursor.setLngLat(null);
    };
  }, [onMap, gl]);

  if (!gl) {
    return (
      <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="m-0 font-heading text-[length:var(--text-lg)] font-bold text-ink">{NO_WEBGL}</p>
        <p className="m-0 max-w-[360px] text-[length:var(--text-sm)] text-ink-muted">
          Peta interaktif membutuhkan WebGL. Ringkasan hasil tetap dapat dibaca di{" "}
          <Link to="/dashboard" className="font-semibold text-primary underline underline-offset-2 hover:text-primary-hover">
            Dashboard
          </Link>
          .
        </p>
      </div>
    );
  }

  // inline position: maplibre-gl.css sets .maplibregl-map { position: relative }, which would collapse the host
  return <div ref={host} style={{ position: "absolute", inset: 0 }} />;
}
