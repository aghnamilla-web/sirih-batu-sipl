/**
 * Legend rows for one layer (LG-02, LG-03). Fixed ranges come from config/layers.ts; ranges that depend on
 * the data (the p2–p98 stretch, quantile breaks) come from the /api/v1/layers legend of the same layer.
 */
import type { LayerConfig } from "@/config/layers";
import type { LegendEntry } from "@/lib/api";
import { formatNumber } from "@/lib/format";

export interface LegendRow {
  color: string; // token name
  label: string;
  range?: string;
  value?: number; // categorical value, for the hover highlight (LG-05)
}

export type LegendModel =
  | { type: "line"; color: string; dashed: boolean; width: number; label: string }
  | { type: "rows"; rows: LegendRow[]; note?: string; highlightable: boolean; unit?: string }
  | { type: "gradient"; colors: string[]; min: string; max: string; unit: string; note?: string }
  | { type: "pending" };

const num = (v: number, digits: number) => formatNumber(v, digits);

/** "0 – < 8", …, "≥ 40" for fixed class breaks (lower bound inclusive, as the API bins them). */
function fixedStepRows(breaks: number[], colors: string[], digits: number): LegendRow[] {
  return colors.map((color, i) => ({
    color,
    label: i < breaks.length - 1 ? `${num(breaks[i], digits)} – < ${num(breaks[i + 1], digits)}` : `≥ ${num(breaks[i], digits)}`,
  }));
}

/**
 * Quantile classes from the API: class i holds (min, max]. A class whose bounds are equal holds no value
 * except for the first (the value itself), so it is left out. Skewed data such as PD has three such classes.
 */
function quantileRows(entries: LegendEntry[], colors: string[], digits: number): LegendRow[] {
  const rows: LegendRow[] = [];
  entries.forEach((e, i) => {
    const min = Number(e.min), max = Number(e.max);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return;
    if (i === 0) {
      rows.push({ color: colors[i], label: min === max ? num(min, digits) : `${num(min, digits)} – ${num(max, digits)}` });
    } else if (max > min) {
      rows.push({ color: colors[i], label: `> ${num(min, digits)} – ${num(max, digits)}` });
    }
  });
  return rows;
}

export function legendModel(cfg: LayerConfig, api?: LegendEntry[] | null): LegendModel {
  const L = cfg.legend;
  switch (L.type) {
    case "line":
      return { type: "line", color: L.color, dashed: !!L.dashed, width: L.width, label: L.label };
    case "categorical":
      return {
        type: "rows",
        note: L.note,
        highlightable: !!L.highlightable,
        rows: L.classes.map((c) => ({ color: c.color, label: c.label, range: c.range, value: c.value })),
      };
    case "gradient": {
      let min = L.min, max = L.max;
      if (min === "data" || max === "data") {
        const vals = (api ?? []).map((e) => Number(e.value)).filter(Number.isFinite);
        if (vals.length < 2) return { type: "pending" };
        if (min === "data") min = vals[0];
        if (max === "data") max = vals[vals.length - 1];
      }
      return { type: "gradient", colors: L.colors, min: num(min as number, L.digits), max: num(max as number, L.digits), unit: L.unit, note: L.note };
    }
    case "steps": {
      if (L.breaks === "data") {
        if (!api?.length) return { type: "pending" };
        return { type: "rows", rows: quantileRows(api, L.colors, L.digits), note: L.note, highlightable: false, unit: L.unit };
      }
      return { type: "rows", rows: fixedStepRows(L.breaks, L.colors, L.digits), note: L.note, highlightable: false, unit: L.unit };
    }
  }
}
