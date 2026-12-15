import { useState } from "react";
import { scaleLinear } from "d3-scale";
import type { Histogram } from "@/lib/api";
import { formatHa, formatInt, formatNumber } from "@/lib/format";
import { ChartFrame, ChartTooltip, DataTable, TipLine, useRoving, useWidth, type Tip } from "./ChartFrame";

export const HIST = { height: 260, top: 28, bottom: 28, left: 56, right: 12, barMax: 24 };
/** a bin taller than this many times the next tallest is cut, with its value written beside it */
export const CUT_RATIO = 2.5;

export interface HistBar {
  i: number;
  from: number;
  to: number;
  count: number;
  kelas: number;
  cut: boolean;
}

/** The class a bin falls in: thresholds 0,25 / 0,50 / 0,75 split [0, 1] into classes 1..4. */
export const kelasOfBin = (from: number, thresholds: number[]) => 1 + thresholds.filter((t) => from >= t - 1e-9).length;

/** Bars and the y domain. Pure, for the tests. */
export function histogramModel(h: Histogram) {
  const thresholds = h.ambang_kelas ?? [];
  const sorted = [...h.counts].sort((a, b) => b - a);
  const cutAt = sorted[0] > CUT_RATIO * (sorted[1] ?? 0) && sorted[1] > 0 ? sorted[1] * 1.15 : null;
  const yMax = cutAt ?? sorted[0];
  const bars: HistBar[] = h.counts.map((count, i) => ({
    i,
    from: h.bins[i],
    to: h.bins[i + 1],
    count,
    kelas: kelasOfBin(h.bins[i], thresholds),
    cut: cutAt !== null && count > cutAt,
  }));
  return { bars, thresholds, yMax };
}

const range = (a: number, b: number) => `${formatNumber(a, 2)}–${formatNumber(b, 2)}`;

/** A column whose data end has 4 px corners and whose base is square. */
function barPath(x: number, y: number, w: number, base: number) {
  const r = Math.min(4, w / 2, base - y);
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`;
}

/**
 * Index distribution (DB-06): 20 bins of 0,05 in one neutral colour, dashed threshold lines at the class
 * boundaries, each class named above its band.
 */
export function IndexHistogram({
  histogram,
  kelasLabel,
  pixelHa,
  source,
  className,
}: {
  histogram: Histogram;
  kelasLabel: Record<number, string>;
  pixelHa: number;
  source: string;
  className?: string;
}) {
  const [box, measured] = useWidth<HTMLDivElement>();
  const W = measured || 520;
  const { bars, thresholds, yMax } = histogramModel(histogram);
  const [hover, setHover] = useState<number | null>(null);
  const roving = useRoving(bars.length);
  const on = roving.active ?? hover;

  const base = HIST.height - HIST.bottom;
  const x = scaleLinear().domain([0, 1]).range([HIST.left, W - HIST.right]);
  const y = scaleLinear().domain([0, yMax]).range([base, HIST.top]).nice(4);
  const ticks = y.ticks(4);
  const edges = [0, ...thresholds, 1];
  const cutBars = bars.filter((b) => b.cut);

  const tipFor = (b: HistBar): Tip => {
    const slot = x(b.to) - x(b.from);
    return {
      x: Math.min(Math.max(x(b.from) + slot / 2, 80), W - 80),
      y: b.cut ? HIST.top : y(b.count),
      content: (
        <>
          <p className="m-0 mb-1 font-semibold">Indeks {range(b.from, b.to)}</p>
          <TipLine label="Kelas" value={kelasLabel[b.kelas] ?? `${b.kelas}`} swatch={`var(--class-${b.kelas})`} />
          <TipLine label="Piksel" value={formatInt(b.count)} />
          <TipLine label="Luas" value={formatHa(b.count * pixelHa)} />
        </>
      ),
    };
  };

  return (
    <ChartFrame
      className={className}
      title="Distribusi indeks kesesuaian"
      unit="Jumlah piksel 30 m per selang indeks 0,05"
      source={source}
      note={cutBars.length ? `Batang ${cutBars.map((b) => range(b.from, b.to)).join(", ")} dipotong agar batang lain terbaca; nilainya ditulis di sampingnya.` : undefined}
      table={
        <DataTable
          caption="Distribusi indeks kesesuaian, 20 selang"
          head={["Selang indeks", "Kelas", "Piksel", "Luas (ha)"]}
          rows={bars.map((b) => [range(b.from, b.to), kelasLabel[b.kelas] ?? `${b.kelas}`, formatInt(b.count), formatNumber(b.count * pixelHa, 2)])}
        />
      }
    >
      <div ref={box} className="relative" onMouseLeave={() => setHover(null)}>
        <svg
          viewBox={`0 0 ${W} ${HIST.height}`}
          width="100%"
          className="block h-auto overflow-visible rounded-sm outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          tabIndex={0}
          role="img"
          aria-label="Histogram indeks kesesuaian. Tekan panah untuk membaca tiap selang."
          onKeyDown={roving.onKeyDown}
          onBlur={roving.onBlur}
          data-testid="histogram"
        >
          {/* grid and y axis */}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={HIST.left} x2={W - HIST.right} y1={y(t)} y2={y(t)} stroke="var(--color-border)" strokeWidth={1} />
              <text x={HIST.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="num" fontSize={11} fill="var(--color-text-secondary)">
                {formatInt(t)}
              </text>
            </g>
          ))}

          {/* class names above their bands */}
          {edges.slice(0, -1).map((from, k) => {
            // on a narrow card the full name does not fit its band: keep its first word ("Kurang")
            const full = kelasLabel[k + 1] ?? "";
            const band = x(edges[k + 1]) - x(from);
            const text = full.length * 6.2 + 8 <= band ? full : full.split(" ")[0];
            return (
              <text key={from} x={(x(from) + x(edges[k + 1])) / 2} y={12} textAnchor="middle" fontSize={11} fill="var(--color-text-secondary)" data-testid="band-label">
                <title>{full}</title>
                {text}
              </text>
            );
          })}

          {bars.map((b) => {
            const slot = x(b.to) - x(b.from);
            const w = Math.min(HIST.barMax, slot - 2);
            const bx = x(b.from) + (slot - w) / 2;
            const top = b.cut ? HIST.top : y(b.count);
            return (
              <g key={b.i} data-bin={b.i} data-kelas={b.kelas} onMouseEnter={() => setHover(b.i)}>
                <rect x={x(b.from)} y={HIST.top - 8} width={slot} height={base - HIST.top + 8} fill="transparent" />
                {b.count > 0 ? (
                  <path d={barPath(bx, top, w, base)} fill="var(--color-secondary)" opacity={on === null || on === b.i ? 1 : 0.55} />
                ) : null}
                {b.cut ? (
                  <>
                    {/* the break: two strokes in the card colour across the bar */}
                    <path d={`M${bx - 2},${HIST.top + 18}L${bx + w + 2},${HIST.top + 12}M${bx - 2},${HIST.top + 24}L${bx + w + 2},${HIST.top + 18}`} stroke="var(--color-surface-card)" strokeWidth={3} />
                    <text x={bx + w + 6} y={HIST.top + 10} fontSize={11} className="num" fill="var(--color-text-primary)" data-testid="cut-label">
                      {formatInt(b.count)}
                    </text>
                  </>
                ) : null}
              </g>
            );
          })}

          {/* class thresholds: dashed reference lines, over the bars */}
          {thresholds.map((t) => (
            <line key={t} x1={x(t)} x2={x(t)} y1={18} y2={base} stroke="var(--color-text-secondary)" strokeWidth={1.5} strokeDasharray="6 4" data-testid="threshold" data-value={t} />
          ))}

          {/* x axis */}
          <line x1={HIST.left} x2={W - HIST.right} y1={base} y2={base} stroke="var(--color-border)" strokeWidth={1} />
          {edges.map((t) => (
            <text key={t} x={x(t)} y={base + 18} textAnchor="middle" fontSize={11} className="num" fill="var(--color-text-secondary)">
              {formatNumber(t, 2)}
            </text>
          ))}
        </svg>
        <ChartTooltip tip={on !== null && bars[on] ? tipFor(bars[on]) : null} />
      </div>
    </ChartFrame>
  );
}
