import { Button, KelasBadge } from "@/components";
import { useMap } from "@/features/map-explorer/MapContext";
import { formatNumber, formatShap } from "@/lib/format";
import { useMapStore } from "@/stores/useMapStore";
import { downloadCsv } from "./exportCsv";
import { focusMapCanvas } from "./InspectController";
import { PanelHeader } from "./InspectorPanel";
import { physicalLine } from "./physical";
import type { Kontribusi } from "./types";

/**
 * Compare mode (IN-11): one column per pinned point (1–3): index, class, the ten SHAP values and their
 * physical values. Features follow the ranking of the first pin, so a row is the same feature across columns.
 */
export function ComparePanel() {
  const map = useMap();
  const pinned = useMapStore((s) => s.pinned);
  const unpin = useMapStore((s) => s.unpin);
  const close = useMapStore((s) => s.closeInspect);

  const features: Kontribusi[] = [];
  for (const p of pinned) for (const k of p.data.shap?.kontribusi ?? []) if (!features.some((f) => f.fitur === k.fitur)) features.push(k);
  const cols = pinned.length;
  const grid = { gridTemplateColumns: `minmax(96px, 1.1fr) repeat(${cols}, minmax(0, 1fr))` };
  const cell = "border-t border-hairline px-2 py-2";

  return (
    <>
      <PanelHeader
        title="Bandingkan titik"
        onClose={() => {
          close();
          focusMapCanvas(map);
        }}
      >
        <p className="m-0 mt-1.5 text-[length:var(--text-sm)] text-ink-muted">{cols} dari 3 titik di-pin</p>
      </PanelHeader>

      <div className="px-2 py-3" role="table" aria-label="Perbandingan titik yang di-pin">
        <div className="grid" style={grid} role="row">
          <span role="columnheader" className="px-2 pb-2 text-[length:var(--text-2xs)] text-ink-muted">Titik</span>
          {pinned.map((p) => (
            <div key={p.id} role="columnheader" className="flex items-start justify-between gap-1 px-2 pb-2">
              <span className="sb-pin !pointer-events-auto shrink-0" aria-label={`Titik ${p.id}`}>{p.id}</span>
              <button
                type="button"
                className="rounded-sm px-1 text-[length:var(--text-2xs)] font-medium text-secondary transition-colors duration-micro ease-out hover:bg-sunken hover:text-ink active:bg-hairline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                onClick={() => unpin(p.id)}
                aria-label={`Lepas pin titik ${p.id}`}
              >
                lepas
              </button>
            </div>
          ))}
        </div>

        <Row grid={grid} label="Desa" cellClass={cell}>
          {pinned.map((p) => (
            <span key={p.id} className="text-[length:var(--text-xs)] text-ink">{p.data.admin.desa ?? "di luar desa"}</span>
          ))}
        </Row>
        <Row grid={grid} label="Indeks" cellClass={cell}>
          {pinned.map((p) => (
            <span key={p.id} className="num text-[length:var(--text-md)] text-ink">{formatNumber(p.data.model?.indeks, 3)}</span>
          ))}
        </Row>
        <Row grid={grid} label="Kelas" cellClass={cell}>
          {pinned.map((p) => (p.data.model ? <KelasBadge key={p.id} kelas={p.data.model.kelas} className="h-5 px-1.5 text-[length:var(--text-2xs)]" /> : <span key={p.id} className="text-[length:var(--text-xs)] text-ink-muted">tidak ada</span>))}
        </Row>

        <p className="m-0 mt-4 px-2 pb-1 text-[length:var(--text-xs)] font-semibold text-ink-muted">SHAP dan nilai fisik</p>
        {features.map((f) => (
          <Row key={f.fitur} grid={grid} label={f.label} cellClass={cell}>
            {pinned.map((p) => {
              const k = p.data.shap?.kontribusi.find((c) => c.fitur === f.fitur);
              return (
                <span key={p.id} className="flex flex-col gap-0.5">
                  <span className={k && k.shap < 0 ? "num text-[length:var(--text-xs)] text-[var(--shap-negative)]" : "num text-[length:var(--text-xs)] text-[var(--shap-positive)]"}>
                    {formatShap(k?.shap)}
                  </span>
                  <span className="num text-[length:var(--text-2xs)] leading-tight text-ink-muted">{k ? physicalLine(k) : "tidak ada"}</span>
                </span>
              );
            })}
          </Row>
        ))}
      </div>

      <footer className="sticky bottom-0 flex gap-2 border-t border-hairline bg-card px-4 py-3">
        <Button variant="secondary" size="sm" onClick={() => downloadCsv(pinned.map((p) => ({ no: p.id, data: p.data })))}>
          Ekspor CSV
        </Button>
      </footer>
    </>
  );
}

function Row({ grid, label, cellClass, children }: { grid: React.CSSProperties; label: string; cellClass: string; children: React.ReactNode[] }) {
  return (
    <div className="grid items-start" style={grid} role="row">
      <span role="rowheader" className={`${cellClass} text-[length:var(--text-xs)] text-ink-muted`}>{label}</span>
      {children.map((c, i) => (
        <span key={i} role="cell" className={cellClass}>
          {c}
        </span>
      ))}
    </div>
  );
}
