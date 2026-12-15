/**
 * Waterfall geometry (IN-04), shared by the SVG in the panel and the canvas behind the PNG export (IN-13),
 * so both draw the same chart. Bars start at base_value, run in |SHAP| order, and the chart ends at prediksi.
 */
import { scaleLinear } from "d3-scale";
import type { InspectResponse, Kontribusi } from "./types";

export const WF = {
  width: 344,
  labelW: 148,
  valueW: 56,
  gap: 8,
  headH: 22, // "base 0,303"
  rowH: 40, // label + bar on line 1, physical value on line 2
  footH: 26, // "prediksi 0,805"
  barH: 12,
} as const;

export interface WaterfallRow {
  k: Kontribusi;
  from: number; // cumulative value before this feature
  to: number; // after
  y: number; // top of the row
  x0: number; // bar left, px
  x1: number; // bar right, px
}

export interface WaterfallModel {
  rows: WaterfallRow[];
  base: number;
  prediksi: number;
  height: number;
  barLeft: number;
  barRight: number;
  x: (v: number) => number;
}

/** The ten contributions, largest |SHAP| first (the API sorts them; the chart does not rely on it). */
export function orderedContributions(shap: NonNullable<InspectResponse["shap"]>): Kontribusi[] {
  return [...shap.kontribusi].sort((a, b) => Math.abs(b.shap) - Math.abs(a.shap));
}

export function waterfallModel(shap: NonNullable<InspectResponse["shap"]>, width: number = WF.width): WaterfallModel {
  const list = orderedContributions(shap);
  const barLeft = WF.labelW + WF.gap;
  const barRight = width - WF.valueW - WF.gap;

  let acc = shap.base_value;
  const steps = list.map((k) => {
    const from = acc;
    acc += k.shap;
    return { k, from, to: acc };
  });
  const all = [shap.base_value, shap.prediksi, ...steps.flatMap((s) => [s.from, s.to])];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pad = Math.max((hi - lo) * 0.06, 0.01);
  const x = scaleLinear().domain([lo - pad, hi + pad]).range([barLeft, barRight]);

  const rows = steps.map((s, i) => {
    const a = x(Math.min(s.from, s.to));
    const b = x(Math.max(s.from, s.to));
    // a contribution of ±0,000 still gets a hairline, so ten rows always show ten marks
    return { ...s, y: WF.headH + i * WF.rowH, x0: a, x1: Math.max(b, a + 1) };
  });

  return {
    rows,
    base: shap.base_value,
    prediksi: shap.prediksi,
    height: WF.headH + rows.length * WF.rowH + WF.footH,
    barLeft,
    barRight,
    x,
  };
}
