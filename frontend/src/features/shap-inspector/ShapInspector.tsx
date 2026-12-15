import { useEffect, useRef } from "react";
import { useMap } from "@/features/map-explorer/MapContext";
import { cx } from "@/lib/cx";
import { useMapStore } from "@/stores/useMapStore";
import { ComparePanel } from "./ComparePanel";
import { InspectController, outsideToast } from "./InspectController";
import { InspectorPanel } from "./InspectorPanel";
import { useInspect } from "./useInspect";

/**
 * The SHAP inspector (PRD 7 Phase 6): the click controller and the right panel.
 * IN-14: 400 px beside the map on desktop (≥ 1024 px); a bottom sheet 60 % of the viewport below that.
 * Both scroll on their own.
 */
export function ShapInspector() {
  const map = useMap();
  const point = useMapStore((s) => s.inspectPoint);
  const panel = useMapStore((s) => s.rightPanel);
  const { data, error, pending, retry } = useInspect(point);
  const aside = useRef<HTMLElement>(null);

  // EC-02: the server says the point is outside the study area
  useEffect(() => {
    if (data?.status === "OUTSIDE_STUDY_AREA") {
      outsideToast();
      useMapStore.getState().closeInspect();
    }
  }, [data]);

  // the map gives room to the panel, and the clicked point stays in view
  const open = panel !== "closed";
  useEffect(() => {
    if (!map) return;
    const id = requestAnimationFrame(() => {
      map.resize();
      if (!point || !open) return;
      const c = map.getContainer();
      const sheet = window.matchMedia("(max-width: 1023.98px)").matches;
      const sheetH = sheet ? (aside.current?.offsetHeight ?? 0) : 0;
      const p = map.project([point.lng, point.lat]);
      if (p.x < 24 || p.x > c.clientWidth - 24 || p.y < 24 || p.y > c.clientHeight - sheetH - 24) {
        map.easeTo({ center: [point.lng, point.lat], offset: [0, -sheetH / 2], duration: 300 });
      }
    });
    return () => cancelAnimationFrame(id);
  }, [map, open, point]);

  return (
    <>
      <InspectController nodata={data?.status === "NODATA"} />
      {open ? (
        <aside
          ref={aside}
          aria-label={panel === "compare" ? "Panel perbandingan titik" : "Panel inspeksi piksel"}
          data-testid="right-panel"
          className={cx(
            "z-30 flex flex-col overflow-y-auto overscroll-contain bg-card",
            "lg:relative lg:w-[var(--sidebar-right-w)] lg:shrink-0 lg:border-l lg:border-hairline",
            "max-lg:absolute max-lg:inset-x-0 max-lg:bottom-0 max-lg:h-[60dvh] max-lg:rounded-t-xl max-lg:border-t max-lg:border-hairline max-lg:shadow-panel",
          )}
        >
          {panel === "compare" ? <ComparePanel /> : point ? <InspectorPanel point={point} data={data} error={error} pending={pending} onRetry={retry} /> : null}
        </aside>
      ) : null}
    </>
  );
}
