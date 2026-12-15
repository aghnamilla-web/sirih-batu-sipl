/**
 * Map extent and zoom limits (PRD 4.3.5, MI-07). Owner decision (Phase 9): zoom 8 to 18. MapLibre's maxBounds would stop
 * zooming out near z 10.6 (the whole viewport must fit inside it), so the bounds now hold the map centre instead:
 * the view can widen to z 8, but it cannot be dragged away from Kota Batu plus 10 km.
 */
export type Bounds = [west: number, south: number, east: number, north: number];

/** Kota Batu boundary bbox in EPSG:4326 (manifest.json, admin-kecamatan bounds_4326). */
export const KOTA_BOUNDS: Bounds = [112.474627, -7.939479, 112.595742, -7.732579];
export const BUFFER_KM = 10;
export const MIN_ZOOM = 8;
export const MAX_ZOOM = 18;
export const FIT_PADDING = 40;

/** Rasters are served from MIN_ZOOM to z 14; above 14 MapLibre overzooms the z14 tiles (30 m pixels stay square). */
export const RASTER_MAX_SOURCE_ZOOM = 14;

const KM_PER_DEG_LAT = 110.574;

/** bbox grown by `km` on every side (longitude degrees shrink with latitude). */
export function bufferBounds([w, s, e, n]: Bounds, km: number): Bounds {
  const lat = ((s + n) / 2) * (Math.PI / 180);
  const dLat = km / KM_PER_DEG_LAT;
  const dLon = km / (111.32 * Math.cos(lat));
  return [w - dLon, s - dLat, e + dLon, n + dLat];
}

/** The map centre stays inside this box. */
export const MAX_BOUNDS: Bounds = bufferBounds(KOTA_BOUNDS, BUFFER_KM);

/** [lng, lat] moved to the nearest point inside `b`. */
export function clampToBounds([lng, lat]: [number, number], [w, s, e, n]: Bounds = MAX_BOUNDS): [number, number] {
  return [Math.min(e, Math.max(w, lng)), Math.min(n, Math.max(s, lat))];
}

export const DATA_RESOLUTION = "30 m/piksel";
export const DATA_CRS = "EPSG:32749 → disajikan EPSG:3857";
