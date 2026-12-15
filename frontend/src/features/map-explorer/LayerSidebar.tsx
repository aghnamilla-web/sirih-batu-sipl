import { useId } from "react";
import { Button, Slider, Toggle } from "@/components";
import { LAYER_GROUPS, type LayerConfig, layersInGroup } from "@/config/layers";
import { cx } from "@/lib/cx";
import { useMapStore } from "@/stores/useMapStore";
import { VillageSearch } from "./VillageSearch";

/**
 * Left sidebar (PRD 4.3.3): village search, then the four groups in render order (LY-01), each layer with
 * a visibility switch and an opacity slider in 5 % steps (LY-02), then "Reset tampilan" (LY-05).
 */
export const TILE_FAILED = "Tile layer gagal dimuat";

function LayerRow({ layer }: { layer: LayerConfig }) {
  const st = useMapStore((s) => s.layers[layer.id]);
  const setVisible = useMapStore((s) => s.setVisible);
  const setOpacity = useMapStore((s) => s.setOpacity);
  const failed = useMapStore((s) => !!s.tileErrors[layer.id]);
  const pct = Math.round(st.opacity * 100);

  // EC-09: the layer stays listed, with a warning sign and its tooltip
  const label = failed ? (
    <span className="inline-flex items-center gap-1.5">
      {layer.title}
      <span title={TILE_FAILED} className="inline-flex text-[var(--status-warning)]" data-testid="tile-error">
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 3.5 17.5 16.5h-15zM10 8.5v3.5M10 14.25v.01" />
        </svg>
        <span className="sr-only">{TILE_FAILED}</span>
      </span>
    </span>
  ) : (
    layer.title
  );

  return (
    <li className="py-1.5" data-layer-id={layer.id}>
      <Toggle checked={st.visible} onCheckedChange={(v) => setVisible(layer.id, v)} label={label} />
      <Slider
        className="mt-1 pl-14 pr-2"
        label={`Opasitas ${layer.title}`}
        hideLabel
        value={pct}
        min={0}
        max={100}
        step={5}
        format={(v) => `${v} %`}
        disabled={!st.visible}
        onValueChange={(v) => setOpacity(layer.id, v / 100)}
      />
    </li>
  );
}

function Group({ id, title }: { id: (typeof LAYER_GROUPS)[number]["id"]; title: string }) {
  const collapsed = useMapStore((s) => s.collapsedGroups[id]);
  const toggle = useMapStore((s) => s.toggleGroup);
  const layers = layersInGroup(id);
  const activeCount = useMapStore((s) => layers.filter((l) => s.layers[l.id]?.visible).length);
  const bodyId = useId();

  return (
    <section aria-labelledby={`${bodyId}-h`} className="border-b border-hairline py-2 last:border-b-0">
      <h3 id={`${bodyId}-h`} className="m-0">
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          onClick={() => toggle(id)}
          className="flex h-9 w-full items-center gap-2 rounded-md px-2 text-left font-body text-[length:var(--text-sm)] font-semibold text-ink transition-colors duration-micro ease-out hover:bg-sunken"
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" className={cx("size-4 shrink-0 text-ink-faint transition-transform duration-micro ease-out motion-reduce:transition-none", collapsed && "-rotate-90")} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m4 6 4 4 4-4" />
          </svg>
          <span className="flex-1">{title}</span>
          <span className="num text-[length:var(--text-2xs)] font-normal text-ink-muted">
            {activeCount}/{layers.length} aktif
          </span>
        </button>
      </h3>
      <ul id={bodyId} hidden={collapsed} className="m-0 list-none p-0">
        {layers.map((l) => (
          <LayerRow key={l.id} layer={l} />
        ))}
      </ul>
    </section>
  );
}

export function LayerSidebar({ className, id }: { className?: string; id?: string }) {
  const reset = useMapStore((s) => s.reset);
  return (
    <aside id={id} aria-label="Lapisan peta" className={cx("flex min-h-0 flex-col bg-canvas", className)}>
      {/* the group headings are h3: this keeps the outline h1 > h2 > h3 for screen readers */}
      <h2 className="sr-only">Lapisan peta</h2>
      <div className="border-b border-hairline p-4">
        <VillageSearch />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
        {LAYER_GROUPS.map((g) => (
          <Group key={g.id} id={g.id} title={g.title} />
        ))}
      </div>
      <div className="border-t border-hairline p-4">
        <Button variant="secondary" className="w-full" onClick={reset}>
          Reset tampilan
        </Button>
      </div>
    </aside>
  );
}
