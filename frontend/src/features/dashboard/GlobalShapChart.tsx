import { useState } from "react";
import { formatNumber } from "@/lib/format";
import { cx } from "@/lib/cx";
import { ChartFrame, ChartTooltip, DataTable, TipLine, useRoving, type Tip } from "./ChartFrame";
import type { ShapRow } from "./data";

/**
 * Global importance (DB-07): mean |SHAP| per variable as a share of the total, ranked. One neutral colour
 * (--color-secondary, Basalt Slate): |SHAP| has no direction, so the red and blue of the waterfall would lie.
 */
export function GlobalShapChart({ rows, source, className }: { rows: ShapRow[]; source: string; className?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const roving = useRoving(rows.length);
  const on = roving.active ?? hover;
  const max = Math.max(...rows.map((r) => r.persen), 1);

  const tipFor = (r: ShapRow, i: number): Tip => ({
    x: 260,
    y: i * 32,
    content: (
      <>
        <p className="m-0 mb-1 font-semibold">{r.label}</p>
        <TipLine label="Rerata |SHAP|" value={formatNumber(r.meanAbs, 4)} />
        <TipLine label="Bagian" value={`${formatNumber(r.persen, 2)} %`} />
      </>
    ),
  });

  return (
    <ChartFrame
      className={className}
      title="Kepentingan global variabel"
      unit="Bagian dari total rerata |SHAP| (%)"
      source={source}
      table={
        <DataTable
          caption="Kepentingan global variabel, rerata nilai SHAP absolut"
          head={["Variabel", "Rerata |SHAP|", "Bagian (%)"]}
          rows={rows.map((r) => [r.label, formatNumber(r.meanAbs, 4), formatNumber(r.persen, 2)])}
        />
      }
    >
      <div className="relative">
      <ol
        className="m-0 flex list-none flex-col gap-1 rounded-sm p-0 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        tabIndex={0}
        aria-label="Kepentingan global variabel. Tekan panah untuk membaca tiap variabel."
        onKeyDown={roving.onKeyDown}
        onBlur={roving.onBlur}
        onMouseLeave={() => setHover(null)}
        data-testid="shap-global"
      >
        {rows.map((r, i) => (
          <li key={r.fitur} className="grid h-7 grid-cols-[148px_minmax(0,1fr)] items-center gap-3" data-fitur={r.fitur} onMouseEnter={() => setHover(i)}>
            <span className={cx("truncate text-[length:var(--text-sm)] text-ink", on === i && "font-semibold")}>{r.label}</span>
            <span className="flex min-w-0 items-center gap-2">
              {r.persen > 0 ? (
                <span
                  className="h-3 shrink-0 rounded-r-[4px] bg-secondary transition-opacity duration-micro"
                  style={{ width: `calc((100% - 56px) * ${r.persen / max})`, opacity: on === null || on === i ? 1 : 0.55 }}
                  data-testid="shap-bar"
                />
              ) : null}
              <span className="num shrink-0 text-[length:var(--text-xs)] text-ink-muted">{formatNumber(r.persen, 1)} %</span>
            </span>
          </li>
        ))}
      </ol>
      <ChartTooltip tip={on !== null && rows[on] ? tipFor(rows[on], on) : null} />
      </div>
    </ChartFrame>
  );
}
