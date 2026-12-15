import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { tileUrl } from "@/lib/api";
import { cx } from "@/lib/cx";

/**
 * A static mini-map for "Sekilas Hasil": the cnn-kelas tiles from the API, in Web Mercator,
 * clipped to the Kota Batu boundary (public/data/vector/kota_boundary.geojson) and outlined.
 * No MapLibre: a few <image> tiles inside one SVG, so the landing bundle stays small.
 * If the tiles cannot load (API down, data not ready) the outline stays and a note says why.
 */
type Ring = [number, number][];
interface BoundaryFC {
  features: Array<{ geometry: { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] } }>;
}

const TILE = 256;
const LAYER = "cnn-kelas";

/** lon/lat to global pixel coordinates at zoom z (Web Mercator). */
function project(lon: number, lat: number, z: number): [number, number] {
  const n = TILE * 2 ** z;
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}

function rings(fc: BoundaryFC): Ring[] {
  return fc.features.flatMap((f) => (f.geometry.type === "Polygon" ? f.geometry.coordinates : f.geometry.coordinates.flat()));
}

export function MiniMap({ className }: { className?: string }) {
  const boundary = useQuery<BoundaryFC>({
    queryKey: ["vector", "kota_boundary"],
    queryFn: async ({ signal }) => {
      const r = await fetch("/data/vector/kota_boundary.geojson", { signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
    staleTime: Infinity,
  });
  const [failed, setFailed] = useState(0);

  const geo = useMemo(() => {
    if (!boundary.data) return null;
    const all = rings(boundary.data);
    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const r of all) for (const [lon, lat] of r) {
      minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
      minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
    }
    // the zoom whose tiles show the city about 640 px wide, inside the source's native range
    const z = Math.max(10, Math.min(13, Math.floor(Math.log2((640 * 360) / ((maxLon - minLon) * TILE)))));
    const [x0, y0] = project(minLon, maxLat, z);
    const [x1, y1] = project(maxLon, minLat, z);
    const pad = 8;
    const d = all
      .map((r) => "M" + r.map(([lon, lat]) => project(lon, lat, z).map((v) => v.toFixed(1)).join(" ")).join("L") + "Z")
      .join("");
    const tiles: Array<{ x: number; y: number; href: string }> = [];
    for (let tx = Math.floor(x0 / TILE); tx <= Math.floor(x1 / TILE); tx++)
      for (let ty = Math.floor(y0 / TILE); ty <= Math.floor(y1 / TILE); ty++)
        tiles.push({ x: tx * TILE, y: ty * TILE, href: tileUrl(LAYER).replace("{z}", String(z)).replace("{x}", String(tx)).replace("{y}", String(ty)) });
    return { d, tiles, viewBox: `${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}` };
  }, [boundary.data]);

  const tilesDown = geo != null && failed >= geo.tiles.length;

  return (
    <figure className={cx("m-0 min-w-0", className)}>
      <div className="relative overflow-hidden rounded-lg border border-hairline bg-card">
        {geo ? (
          <svg viewBox={geo.viewBox} role="img" aria-label="Peta mini kelas kesesuaian lokasi taman Kota Batu" className="block h-auto w-full">
            <defs>
              <clipPath id="kota-clip">
                <path d={geo.d} />
              </clipPath>
            </defs>
            <path d={geo.d} className="fill-[color:var(--color-surface-sunken)]" />
            <g clipPath="url(#kota-clip)" style={{ imageRendering: "pixelated" }}>
              {geo.tiles.map((t) => (
                <image key={t.href} href={t.href} x={t.x} y={t.y} width={TILE} height={TILE} preserveAspectRatio="none" onError={() => setFailed((n) => n + 1)} />
              ))}
            </g>
            <path d={geo.d} fill="none" className="stroke-[color:var(--map-admin-line)]" strokeWidth={1.25} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
        ) : (
          <div className="aspect-[4/5] w-full bg-sunken" aria-hidden="true" />
        )}
      </div>
      <figcaption className="mt-3 text-[length:var(--text-sm)] text-ink-muted">
        {boundary.isError
          ? "Batas wilayah belum tersedia. Jalankan make pipeline untuk membuatnya."
          : tilesDown
            ? "Lapisan kelas belum dapat dimuat dari API. Yang tampil hanya batas Kota Batu."
            : "Kelas kesesuaian per piksel 30 m di dalam batas Kota Batu."}
      </figcaption>
    </figure>
  );
}
