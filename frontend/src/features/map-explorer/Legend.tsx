import { useId } from "react";
import { LAYER_GROUPS, layersInGroup, type LayerConfig } from "@/config/layers";
import { cx } from "@/lib/cx";
import { useMapStore } from "@/stores/useMapStore";
import { useLayerCatalog } from "./data";
import { legendModel, type LegendModel } from "./legendModel";

/**
 * Legend panel over the map (LG-01..LG-05): only the visible layers, in sidebar order, foldable.
 * Categorical swatches 12 Ã— 12 px, continuous ramps 160 Ã— 8 px. Pointing at a class of a categorical
 * layer dims the other classes on the map to 20 % (LG-05, rendered by the API).
 */
const swatch = (token: string) => ({ background: `var(${token})` });

function Body({ layer, model }: { layer: LayerConfig; model: LegendModel }) {
  const highlight = useMapStore((s) => s.highlight);
  const setHighlight = useMapStore((s) => s.setHighlight);

  switch (model.type) {
    case "pending":
      return <p className="m-0 text-[length:var(--text-xs)] text-ink-muted">Rentang nilai dimuat dari API</p>;
    case "line":
      return (
        <div className="flex items-center gap-2">
          <svg aria-hidden="true" width="24" height="12" className="shrink-0 rounded-sm bg-[var(--map-swatch-ground)]">
            <line x1="1" y1="6" x2="23" y2="6" style={{ stroke: `var(${model.color})` }} strokeWidth={model.width} strokeDasharray={model.dashed ? "2 2" : undefined} />
          </svg>
          <span className="text-[length:var(--text-xs)] font-medium text-ink">{model.label}</span>
        </div>
      );
    case "gradient":
      return (
        <div>
          <div
            aria-hidden="true"
            className="h-2 w-[160px] rounded-sm ring-1 ring-inset ring-hairline"
            style={{ background: `linear-gradient(to right, ${model.colors.map((c) => `var(${c})`).join(", ")})` }}
          />
          <div className="mt-1 flex w-[160px] justify-between font-mono text-[length:var(--text-2xs)] tabular-nums text-ink-muted">
            <span>{model.min}</span>
            <span>
              {model.max} {model.unit}
            </span>
          </div>
          {model.note ? <p className="m-0 mt-1 text-[length:var(--text-2xs)] text-ink-muted">{model.note}</p> : null}
        </div>
      );
    case "rows":
      return (
        <div>
          <ul className="m-0 list-none space-y-1 p-0">
            {model.rows.map((r) => {
              const lit = model.highlightable && highlight?.layerId === layer.id && highlight.value === r.value;
              const interactive = model.highlightable && r.value != null;
              const on = () => interactive && setHighlight({ layerId: layer.id, value: r.value! });
              const off = () => interactive && setHighlight(null);
              return (
                <li
                  key={r.label}
                  tabIndex={interactive ? 0 : undefined}
                  aria-label={interactive ? `${r.label}${r.range ? `, indeks ${r.range}` : ""}. Sorot di peta` : undefined}
                  onMouseEnter={on}
                  onMouseLeave={off}
                  onFocus={on}
                  onBlur={off}
                  className={cx(
                    "flex items-center gap-2 rounded-sm",
                    interactive && "-mx-1 cursor-default px-1 transition-colors duration-micro ease-out hover:bg-sunken",
                    lit && "bg-sunken",
                  )}
                >
                  <span aria-hidden="true" className="size-3 shrink-0 rounded-sm ring-1 ring-inset ring-hairline" style={swatch(r.color)} />
                  <span className="min-w-0 flex-1 truncate text-[length:var(--text-xs)] font-medium text-ink">
                    {r.label}
                    {model.unit && !r.range ? <span className="font-normal text-ink-muted"> {model.unit}</span> : null}
                  </span>
                  {r.range ? <span className="shrink-0 font-mono text-[length:var(--text-2xs)] tabular-nums text-ink-muted">{r.range}</span> : null}
                </li>
              );
            })}
          </ul>
          {model.note ? <p className="m-0 mt-2 text-[length:var(--text-xs)] text-ink-muted">{model.note}</p> : null}
        </div>
      );
  }
}

export function Legend({ className }: { className?: string }) {
  const open = useMapStore((s) => s.legendOpen);
  const setOpen = useMapStore((s) => s.setLegendOpen);
  const layers = useMapStore((s) => s.layers);
  const catalog = useLayerCatalog();
  const bodyId = useId();

  const visible = LAYER_GROUPS.flatMap((g) => layersInGroup(g.id)).filter((l) => layers[l.id]?.visible);
  const apiLegend = (id: string) => catalog.data?.layers.find((e) => e.id === id)?.legend;

  return (
    <section aria-labelledby={`${bodyId}-h`} className={cx("w-[248px] rounded-lg border border-hairline bg-card shadow-panel", className)}>
      <h2 id={`${bodyId}-h`} className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen(!open)}
          className="flex h-10 w-full items-center gap-2 rounded-lg px-3 text-left font-heading text-[length:var(--text-md)] font-bold text-ink transition-colors duration-micro ease-out hover:bg-sunken"
        >
          <span className="flex-1">Legenda</span>
          <svg aria-hidden="true" viewBox="0 0 16 16" className={cx("size-4 text-ink-faint transition-transform duration-micro ease-out motion-reduce:transition-none", !open && "rotate-180")} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m4 6 4 4 4-4" />
          </svg>
        </button>
      </h2>
      <div id={bodyId} hidden={!open} className="max-h-[min(52vh,440px)] overflow-y-auto border-t border-hairline px-3 pb-3">
        {visible.length === 0 ? (
          <p className="m-0 pt-3 text-[length:var(--text-xs)] text-ink-muted">Belum ada lapisan yang aktif.</p>
        ) : (
          visible.map((l) => (
            <div key={l.id} data-legend-id={l.id} className="border-b border-hairline py-3 last:border-b-0 last:pb-0">
              <h3 className="m-0 mb-2 font-body text-[length:var(--text-xs)] font-semibold text-ink">{l.title}</h3>
              <Body layer={l} model={legendModel(l, apiLegend(l.id))} />
            </div>
          ))
        )}
      </div>
    </section>
  );
}
