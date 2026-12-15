/**
 * Physical values under each SHAP bar (IN-05): the point value and the 450 m window mean for continuous
 * features, the share of the window for land-cover channels. The unit comes from the API.
 */
import { formatNumber, formatPercent } from "@/lib/format";
import type { Kontribusi } from "./types";

/** decimals per unit, so 3,0° and 29 m read naturally */
const DIGITS: Record<string, number> = { "°": 1, m: 0, mdpl: 0, "jiwa/ha": 1, indeks: 2 };

export const isLandCover = (k: Pick<Kontribusi, "fitur">) => k.fitur.startsWith("LC_");

/** "3,0°", "29 m", "0,13" (NDVI is an index: its unit is the label) */
export function withUnit(value: number | null | undefined, satuan: string): string {
  const d = DIGITS[satuan] ?? 2;
  const n = formatNumber(value, d);
  if (n === "—") return n;
  if (satuan === "°") return `${n}°`;
  if (satuan === "indeks" || !satuan) return n;
  return `${n} ${satuan}`;
}

/** The line under a feature label: "3,0° (rerata 5,1°)" or "100 % jendela". */
export function physicalLine(k: Kontribusi): string {
  if (isLandCover(k)) return `${formatPercent(k.nilai_jendela, 0)} jendela`;
  return `${withUnit(k.nilai_titik, k.satuan)} (rerata ${withUnit(k.nilai_jendela, k.satuan)})`;
}

/** The value the narrative quotes: the point for continuous features, the window share for land cover. */
export function quotedValue(k: Kontribusi): string {
  return isLandCover(k) ? `${formatPercent(k.nilai_jendela, 0)} jendela` : withUnit(k.nilai_titik, k.satuan);
}
