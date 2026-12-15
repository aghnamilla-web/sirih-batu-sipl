import type { ReactNode } from "react";
import { basemapById } from "@/config/basemaps";
import { DATA_CRS, DATA_RESOLUTION, RASTER_MAX_SOURCE_ZOOM } from "@/config/map";
import { cx } from "@/lib/cx";
import { formatCoord, formatInt, formatNumber } from "@/lib/format";
import { lonLatToUtm49S } from "@/lib/utm";
import { useCursorStore, useMapStore } from "@/stores/useMapStore";

/**
 * Info bar under the map (MI-02..MI-04, MI-08): cursor lat/lon (5 decimals), UTM 49S, zoom, basemap,
 * data resolution and CRS. The scale bar is MapLibre's ScaleControl on the map (MI-01).
 * Cells are parted by hairlines, numbers are tabular so nothing shifts while the pointer moves.
 */
function Cell({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx("flex h-full shrink-0 items-center gap-2 border-l border-hairline px-3 first:border-l-0", className)}>
      <span className="text-ink-muted">{label}</span>
      <span className="num text-ink">{children}</span>
    </div>
  );
}

export function MapInfoBar() {
  const lngLat = useCursorStore((s) => s.lngLat);
  const zoom = useCursorStore((s) => s.zoom);
  const basemap = useMapStore((s) => s.basemap);
  const utm = lngLat ? lonLatToUtm49S(lngLat[0], lngLat[1]) : null;

  return (
    <div
      aria-label="Informasi peta"
      role="group"
      className="flex h-8 shrink-0 items-center overflow-x-auto border-t border-hairline bg-card text-[length:var(--text-2xs)] [scrollbar-width:none]"
    >
      <Cell label="Kursor" className="min-w-[204px]">
        {lngLat ? formatCoord(lngLat[1], lngLat[0], 5) : "di luar peta"}
      </Cell>
      <Cell label="UTM 49S" className="min-w-[232px]">
        {utm ? `${formatInt(utm[0])} E ${formatInt(utm[1])} N` : "—"}
      </Cell>
      <Cell label="Zoom">{formatNumber(zoom, 1)}</Cell>
      <Cell label="Peta dasar">{basemapById(basemap).short}</Cell>
      {/* EC-14: past z 14 the 30 m pixels are stretched (nearest); say so on every screen size */}
      {zoom > RASTER_MAX_SOURCE_ZOOM ? (
        <Cell label="Resolusi data" className="font-semibold">
          <span data-testid="overzoom">30 m</span>
        </Cell>
      ) : (
        <Cell label="Resolusi" className="hidden lg:flex">{DATA_RESOLUTION}</Cell>
      )}
      <Cell label="CRS" className="hidden xl:flex">{DATA_CRS}</Cell>
    </div>
  );
}
