import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { cx } from "@/lib/cx";

/**
 * The frame every dashboard chart wears (DB-09): a title, the unit, the source line, and a data table.
 * The table is always in the DOM. It stays visually hidden for sighted readers until "Lihat tabel" is
 * pressed, so a screen reader always gets the numbers the chart draws.
 */
export function ChartFrame({
  title,
  unit,
  source,
  note,
  table,
  children,
  className,
}: {
  title: string;
  unit: string;
  source: string;
  note?: ReactNode;
  table: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  const id = useId();
  return (
    <section aria-labelledby={`${id}-t`} className={cx("flex min-w-0 flex-col rounded-lg border border-hairline bg-card p-5", className)}>
      <header className="mb-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id={`${id}-t`} className="font-heading text-[length:var(--text-lg)] font-bold leading-snug text-ink">
            {title}
          </h2>
          <p className="mt-1 text-[length:var(--text-sm)] text-ink-muted" data-testid="chart-unit">
            {unit}
          </p>
        </div>
        <button
          type="button"
          aria-expanded={showTable}
          aria-controls={`${id}-tbl`}
          onClick={() => setShowTable((v) => !v)}
          className="shrink-0 rounded-md px-2 py-1 text-[length:var(--text-sm)] font-medium text-secondary transition-colors duration-micro ease-out hover:bg-sunken hover:text-ink active:bg-hairline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {showTable ? "Lihat grafik" : "Lihat tabel"}
        </button>
      </header>

      {/* the drawing is decorative for assistive tech: the table below says the same thing */}
      <div aria-hidden={showTable || undefined} className={cx("flex min-w-0 flex-1 flex-col", showTable && "hidden")}>
        {children}
      </div>
      <div id={`${id}-tbl`} className={cx(showTable ? "min-w-0 flex-1 overflow-x-auto" : "sr-only")} data-testid="chart-table">
        {table}
      </div>

      <footer className="mt-4 flex flex-col gap-1 border-t border-hairline pt-3 text-[length:var(--text-xs)] text-ink-muted">
        {note ? <p className="m-0">{note}</p> : null}
        <p className="m-0" data-testid="chart-source">{source}</p>
      </footer>
    </section>
  );
}

/** A plain data table for ChartFrame: a caption, header cells, numbers right-aligned in mono. */
export function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full border-collapse text-left text-[length:var(--text-sm)]">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-hairline text-ink-muted">
          {head.map((h, i) => (
            <th key={h} scope="col" className={cx("py-2 pr-3 font-medium", i > 0 && "text-right")}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri} className="border-b border-hairline last:border-b-0">
            {r.map((c, i) =>
              i === 0 ? (
                <th key={i} scope="row" className="py-2 pr-3 font-medium text-ink">
                  {c}
                </th>
              ) : (
                <td key={i} className="num py-2 pr-3 text-right text-ink">
                  {c}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ---------------------------------------------------------------- tooltip */

export interface Tip {
  x: number;
  y: number;
  content: ReactNode;
}

/** A tooltip inside a `relative` chart box. Hover and keyboard focus set the same content. */
export function ChartTooltip({ tip }: { tip: Tip | null }) {
  if (!tip) return null;
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 min-w-[148px] -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-md border border-hairline bg-card px-3 py-2 text-[length:var(--text-xs)] text-ink shadow-float"
      style={{ left: tip.x, top: tip.y }}
      data-testid="chart-tooltip"
    >
      {tip.content}
    </div>
  );
}

/** A label/value line inside a tooltip. */
export function TipLine({ label, value, swatch }: { label: string; value: string; swatch?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-0.5">
      <span className="inline-flex items-center gap-1.5 text-ink-muted">
        {swatch ? <span aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: swatch }} /> : null}
        {label}
      </span>
      <span className="num text-ink">{value}</span>
    </div>
  );
}

/* ---------------------------------------------------------------- hooks */

/** The content width of an element, kept current with a ResizeObserver. 0 until measured (and in jsdom). */
export function useWidth<T extends HTMLElement>(): [RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/**
 * One tab stop per chart; the arrow keys move between its marks (roving focus).
 * `onKeyDown` goes on the focusable chart element; `active` is the mark under the keyboard, or null.
 */
export function useRoving(count: number) {
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (active !== null && active >= count) setActive(count ? count - 1 : null);
  }, [active, count]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (!count) return;
    const next: Record<string, number> = {
      ArrowRight: (active ?? -1) + 1,
      ArrowDown: (active ?? -1) + 1,
      ArrowLeft: (active ?? count) - 1,
      ArrowUp: (active ?? count) - 1,
      Home: 0,
      End: count - 1,
    };
    if (e.key in next) {
      e.preventDefault();
      setActive(Math.min(count - 1, Math.max(0, next[e.key])));
    } else if (e.key === "Escape") setActive(null);
  };
  return { active, setActive, onKeyDown, onBlur: () => setActive(null) };
}
