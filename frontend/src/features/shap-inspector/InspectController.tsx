import { useEffect, useRef } from "react";
import maplibregl, { type Map as MlMap, type Marker } from "maplibre-gl";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { useQuery } from "@tanstack/react-query";
import { toast } from "@/components";
import { useMap } from "@/features/map-explorer/MapContext";
import { useMapStore } from "@/stores/useMapStore";
import { inspectMarkerEl, pinMarkerEl, setMarkerNoData } from "./markers";

/** EC-01 / EC-02 */
export const OUTSIDE_MESSAGE = "Titik berada di luar wilayah kajian Kota Batu. Klik di dalam batas kota.";
export const outsideToast = () => toast({ title: OUTSIDE_MESSAGE, tone: "warning", duration: 3000 });

type Boundary = FeatureCollection<Polygon | MultiPolygon>;

export function useKotaBoundary() {
  return useQuery({
    queryKey: ["vector", "kota_boundary"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/data/vector/kota_boundary.geojson", { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as Boundary;
    },
    staleTime: Infinity,
  });
}

/** inside the city? null while the boundary is still loading (then the server decides) */
export function insideKota(boundary: Boundary | undefined, lng: number, lat: number): boolean | null {
  if (!boundary) return null;
  return boundary.features.some((f) => booleanPointInPolygon([lng, lat], f as Feature<Polygon | MultiPolygon>));
}

export function focusMapCanvas(map: MlMap | null) {
  map?.getCanvas().focus({ preventScroll: true });
}

/**
 * Map click → inspect (PRD 7 Phase 6 steps 1–5, 17): test the point against the city, drop the marker,
 * open the panel. Esc closes the panel, removes the marker and gives focus back to the map (IN-10).
 * It also keeps the numbered markers of the pinned points (IN-11).
 */
export function InspectController({ nodata }: { nodata: boolean }) {
  const map = useMap();
  const boundary = useKotaBoundary();
  const boundaryRef = useRef<Boundary | undefined>(undefined);
  boundaryRef.current = boundary.data;
  const marker = useRef<Marker | null>(null);
  const markerEl = useRef<HTMLDivElement | null>(null);
  const point = useMapStore((s) => s.inspectPoint);
  const pinned = useMapStore((s) => s.pinned);
  const panel = useMapStore((s) => s.rightPanel);

  // click
  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const { lng, lat } = e.lngLat;
      if (insideKota(boundaryRef.current, lng, lat) === false) {
        outsideToast(); // no request, no marker; the panel keeps the previous point
        return;
      }
      useMapStore.getState().inspectAt({ lng, lat });
    };
    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
    };
  }, [map]);

  // the inspect marker follows the point at once (IN-01)
  useEffect(() => {
    if (!map) return;
    if (!point) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      markerEl.current = inspectMarkerEl();
      marker.current = new maplibregl.Marker({ element: markerEl.current }).setLngLat([point.lng, point.lat]).addTo(map);
    } else {
      marker.current.setLngLat([point.lng, point.lat]);
    }
    setMarkerNoData(markerEl.current!, false);
  }, [map, point]);

  useEffect(() => {
    if (markerEl.current) setMarkerNoData(markerEl.current, nodata);
  }, [nodata, point]);

  useEffect(
    () => () => {
      marker.current?.remove();
      marker.current = null;
    },
    [],
  );

  // numbered pins
  useEffect(() => {
    if (!map) return;
    const ms = pinned.map((p) => new maplibregl.Marker({ element: pinMarkerEl(p.id) }).setLngLat([p.lng, p.lat]).addTo(map));
    return () => ms.forEach((m) => m.remove());
  }, [map, pinned]);

  // Esc closes the panel (IN-10); the drawer and the search handle their own Esc first
  useEffect(() => {
    if (panel === "closed") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target;
      if (t instanceof Element && t.closest('[role="combobox"], [role="listbox"]')) return;
      useMapStore.getState().closeInspect();
      focusMapCanvas(map);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, map]);

  return null;
}
