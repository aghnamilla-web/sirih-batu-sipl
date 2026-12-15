import { useCallback, useEffect, useId, useState } from "react";
import type { Map as MlMap } from "maplibre-gl";
import { useApiStatus } from "@/components";
import { cx } from "@/lib/cx";
import { ShapInspector } from "@/features/shap-inspector/ShapInspector";
import { BasemapSwitcher } from "./BasemapSwitcher";
import { Legend } from "./Legend";
import { LayerSidebar } from "./LayerSidebar";
import { MapCanvas } from "./MapCanvas";
import { MapContext } from "./MapContext";
import { MapInfoBar } from "./MapInfoBar";

/**
 * Peta (PRD 4.3.1): layer sidebar 320 px on the left, the map, the info bar below it.
 * The SHAP panel opens on the right (400 px) after a click, or as a bottom sheet under 1024 px.
 * Under 768 px the layer sidebar is a drawer over the map.
 */
const NOTICE: Record<string, string | undefined> = {
  down: "API terputus. Lapisan data tidak dapat dimuat; peta dasar tetap tampil.",
  "not-ready": "Data belum siap di server. Lapisan data akan tampil setelah pipeline selesai.",
};

export default function MapPage() {
  const [map, setMap] = useState<MlMap | null>(null);
  const onMap = useCallback((m: MlMap | null) => setMap(m), []);
  const [drawer, setDrawer] = useState(false);
  const drawerId = useId();
  const { state } = useApiStatus();

  useEffect(() => {
    document.title = "Peta · SIRIH-BATU";
    return () => {
      document.title = "SIRIH-BATU · Kesesuaian Lokasi Taman Kota Batu";
    };
  }, []);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  return (
    <MapContext.Provider value={map}>
      <h1 className="sr-only">Peta kesesuaian lokasi taman Kota Batu</h1>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="relative flex min-h-0 flex-1">
          <LayerSidebar
            id={drawerId}
            className={cx(
              "w-[var(--sidebar-left-w)] shrink-0 border-r border-hairline",
              "max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-30 max-md:w-[min(320px,88vw)] max-md:shadow-panel",
              !drawer && "max-md:hidden",
            )}
          />
          {drawer ? (
            <button type="button" aria-label="Tutup panel lapisan" className="absolute inset-0 z-20 bg-[var(--color-scrim)] md:hidden" onClick={() => setDrawer(false)} />
          ) : null}

          <div className="relative min-w-0 flex-1 bg-sunken">
            <MapCanvas onMap={onMap} />

            <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-col items-start gap-2">
              <button
                type="button"
                aria-expanded={drawer}
                aria-controls={drawerId}
                onClick={() => setDrawer(true)}
                className="pointer-events-auto inline-flex h-9 items-center gap-2 rounded-md border border-hairline bg-card px-3 text-[length:var(--text-sm)] font-medium text-ink shadow-float transition-colors duration-micro ease-out hover:bg-sunken md:hidden"
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
                  <path d="m10 3 7 3.5-7 3.5-7-3.5zM3 10l7 3.5 7-3.5M3 13.5 10 17l7-3.5" />
                </svg>
                Lapisan
              </button>
              <BasemapSwitcher className="pointer-events-auto" />
            </div>

            {NOTICE[state] ? (
              <p role="status" className="absolute left-1/2 top-3 z-10 m-0 hidden max-w-[420px] -translate-x-1/2 rounded-md border border-hairline bg-card px-3 py-2 text-[length:var(--text-sm)] text-ink shadow-float lg:block">
                {NOTICE[state]}
              </p>
            ) : null}

            <Legend className="absolute bottom-10 left-3 z-10 max-sm:w-[220px]" />
          </div>
          <ShapInspector />
        </div>
        <MapInfoBar />
      </div>
    </MapContext.Provider>
  );
}
