import { useState } from "react";
import { PixelCell } from "@/components";
import { formatHa, formatInt, formatNumber } from "@/lib/format";
import { cx } from "@/lib/cx";
import { ChartFrame, ChartTooltip, DataTable, TipLine, useRoving, useWidth, type Tip } from "./ChartFrame";
import { KELAS_IDS, type CompositionRow } from "./data";

/** about 7 px a character at 12 px mono, plus 8 px of padding either side */
const labelFits = (px: number, text: string) => px >= text.length * 7 + 16;
const pct = (v: number) => `${formatNumber(v, 1)} %`;
// literal class names, so Tailwind sees them
const FILL = { 1: "bg-kelas-1 text-kelas-text-1", 2: "bg-kelas-2 text-kelas-text-2", 3: "bg-kelas-3 text-kelas-text-3", 4: "bg-kelas-4 text-kelas-text-4" } as const;
const SWATCH = { 1: "bg-kelas-1 ring-1 ring-hairline", 2: "bg-kelas-2", 3: "bg-kelas-3", 4: "bg-kelas-4" } as const;

/**
 * Class composition per district (DB-02): one 100 % segmented bar per unit, the four classes in the
 * --class-1..4 colours, 2 px of card between parts. Hover a part, or focus the chart and use the arrow keys
 * to walk the rows; the tooltip gives ha, % and pixels. With a district filtered, the rows are its villages.
 */
export function ClassByKecamatanChart({ rows, unit, source, className }: { rows: CompositionRow[]; unit: "kecamatan" | "desa"; source: string; className?: string }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<Tip | null>(null);
  const roving = useRoving(rows.length);
  const unitLabel = unit === "kecamatan" ? "Kecamatan" : "Desa";
  const barW = Math.max(0, width - 112); // the row label column is 104 px plus the 8 px gap

  const rowTip = (r: CompositionRow, i: number): Tip => ({
    x: 112 + barW / 2,
    y: i * 44,
    content: (
      <>
        <p className="m-0 mb-1 font-semibold">{r.nama}</p>
        {KELAS_IDS.map((k) => (
          <TipLine key={k} label={r.kelas[k].label} value={`${formatHa(r.kelas[k].luas_ha)}, ${pct(r.kelas[k].persen)}`} swatch={`var(--class-${k})`} />
        ))}
      </>
    ),
  });

  const focusTip = roving.active !== null && rows[roving.active] ? rowTip(rows[roving.active], roving.active) : null;

  return (
    <ChartFrame
      className={className}
      title={unit === "kecamatan" ? "Komposisi kelas per kecamatan" : "Komposisi kelas per desa"}
      unit="Persentase luas wilayah valid (%)"
      source={source}
      table={
        <DataTable
          caption={`Komposisi kelas kesesuaian per ${unit}`}
          head={[unitLabel, ...KELAS_IDS.map((k) => `${rows[0]?.kelas[k].label ?? `Kelas ${k}`} (ha / % / piksel)`)]}
          rows={rows.map((r) => [r.nama, ...KELAS_IDS.map((k) => `${formatHa(r.kelas[k].luas_ha)} / ${pct(r.kelas[k].persen)} / ${formatInt(r.kelas[k].piksel)}`)])}
        />
      }
    >
      <ul className="m-0 mb-4 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[length:var(--text-xs)] text-ink-muted" aria-hidden="true">
        {KELAS_IDS.map((k) => (
          <li key={k} className="inline-flex items-center gap-1.5">
            <PixelCell size={10} className={SWATCH[k]} />
            {rows[0]?.kelas[k].label}
          </li>
        ))}
      </ul>

      <div
        ref={box}
        className="relative my-auto flex flex-col gap-4 rounded-sm outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        tabIndex={0}
        aria-label={`Komposisi kelas per ${unit}. Tekan panah untuk membaca tiap baris.`}
        onKeyDown={roving.onKeyDown}
        onBlur={roving.onBlur}
        onMouseLeave={() => setTip(null)}
        data-testid="composition"
      >
        {rows.map((r, i) => (
          <div key={r.id} className="flex items-center gap-2" data-row={r.id}>
            <span className={cx("w-[104px] shrink-0 truncate text-[length:var(--text-sm)] text-ink", roving.active === i && "font-semibold")}>{r.nama}</span>
            <div className="flex h-7 min-w-0 flex-1 gap-[2px]">
              {KELAS_IDS.map((k) => {
                const s = r.kelas[k];
                if (!s || s.persen <= 0) return null;
                const text = pct(s.persen);
                const fits = labelFits((barW * s.persen) / 100, text);
                return (
                  <div
                    key={k}
                    data-kelas={k}
                    className={cx("flex min-w-0 items-center rounded-[4px] px-2", FILL[k])}
                    style={{ flexGrow: s.persen, flexBasis: 0 }}
                    onMouseMove={(e) => {
                      const host = box.current!.getBoundingClientRect();
                      setTip({
                        x: e.clientX - host.left,
                        y: e.currentTarget.getBoundingClientRect().top - host.top,
                        content: (
                          <>
                            <p className="m-0 mb-1 font-semibold">
                              {r.nama}, {s.label}
                            </p>
                            <TipLine label="Luas" value={formatHa(s.luas_ha)} />
                            <TipLine label="Bagian" value={text} />
                            <TipLine label="Piksel" value={formatInt(s.piksel)} />
                          </>
                        ),
                      });
                    }}
                  >
                    {fits ? <span className="num whitespace-nowrap text-[length:var(--text-xs)] font-medium">{text}</span> : null}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <ChartTooltip tip={focusTip ?? tip} />
      </div>
    </ChartFrame>
  );
}
