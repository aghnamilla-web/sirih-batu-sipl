import { PixelCell } from "@/components";
import { formatInt, formatNumber } from "@/lib/format";
import type { KpiEntry } from "./data";

/** "19.120,23 ha", "212.447 piksel", "0,50 % dari wilayah valid" */
export function kpiValue(k: KpiEntry): string {
  return `${formatNumber(k.nilai, 2)} ${k.satuan}`;
}
export function kpiSub(k: KpiEntry): string {
  return k.sub_satuan === "%" ? `${formatNumber(k.sub, 2)} % dari wilayah valid` : `${formatInt(k.sub)} ${k.sub_satuan}`;
}

/**
 * The four KPI of PRD 4.4 (DB-01), values straight from /stats. The candidate tile, the one number a planner
 * acts on, carries the class-4 pixel cell; the other three stay quiet.
 */
export function KpiRow({ kpi, definisi }: { kpi: KpiEntry[]; definisi?: string }) {
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 xl:grid-cols-4" aria-label="Ringkasan" data-testid="kpi-row">
      {kpi.map((k) => {
        const lead = k.id === "kandidat";
        return (
          <li key={k.id} className="min-w-0 rounded-lg border border-hairline bg-card px-5 py-4" data-kpi={k.id}>
            <p className="m-0 inline-flex items-center gap-2 text-[length:var(--text-sm)] font-medium text-ink-muted">
              {lead ? <PixelCell size={10} className="bg-kelas-4" /> : null}
              {k.label}
            </p>
            <p className="m-0 mt-2 text-[length:var(--text-2xl)] font-semibold leading-tight text-ink" data-testid="kpi-value">
              {kpiValue(k)}
            </p>
            <p className="num m-0 mt-1 text-[length:var(--text-sm)] text-ink-muted">{kpiSub(k)}</p>
            {lead && definisi ? <p className="m-0 mt-2 text-[length:var(--text-xs)] text-ink-faint">{definisi}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}
