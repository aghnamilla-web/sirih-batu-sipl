/**
 * Number formatting (PRD 3.3).
 * - Values and narrative: Intl.NumberFormat("id-ID") — decimal comma, thousands dot: 19.120,23 ha.
 * - Geographic coordinates: dot decimal (-7.8712, 112.5268), the GIS copy-paste convention.
 * - SHAP values: always signed, with a true minus sign: +0,214 / −0,084.
 */

const LOCALE = "id-ID";
const MINUS = "−";

const cache = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number, style: "decimal" | "percent" = "decimal"): Intl.NumberFormat {
  const key = `${style}:${min}:${max}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, { style, minimumFractionDigits: min, maximumFractionDigits: max });
    cache.set(key, f);
  }
  return f;
}

const isNum = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** A plain value with a fixed number of decimals: formatNumber(0.8642, 3) → "0,864". */
export function formatNumber(value: number | null | undefined, decimals = 2, fallback = "—"): string {
  if (!isNum(value)) return fallback;
  return nf(decimals, decimals).format(value).replace("-", MINUS);
}

/** An integer with thousands separators: 212447 → "212.447". */
export function formatInt(value: number | null | undefined, fallback = "—"): string {
  if (!isNum(value)) return fallback;
  return nf(0, 0).format(Math.round(value)).replace("-", MINUS);
}

/** Area in hectares: 19120.234 → "19.120,23 ha". */
export function formatHa(value: number | null | undefined, decimals = 2, fallback = "—"): string {
  if (!isNum(value)) return fallback;
  return `${formatNumber(value, decimals)} ha`;
}

/** A share 0–1 as percent: 0.4213 → "42,1 %". Indonesian style puts a space before %. */
export function formatPercent(share: number | null | undefined, decimals = 1, fallback = "—"): string {
  if (!isNum(share)) return fallback;
  return `${formatNumber(share * 100, decimals)} %`;
}

/** A metric with its spread: formatPlusMinus(0.8279, 0.0812, 4) → "0,8279 ± 0,0812". */
export function formatPlusMinus(value: number | null | undefined, spread: number | null | undefined, decimals = 4): string {
  if (!isNum(value)) return "—";
  return isNum(spread) ? `${formatNumber(value, decimals)} ± ${formatNumber(spread, decimals)}` : formatNumber(value, decimals);
}

/** A SHAP contribution, always signed: 0.2141 → "+0,214", -0.084 → "−0,084", 0 → "±0,000". */
export function formatShap(value: number | null | undefined, decimals = 3, fallback = "—"): string {
  if (!isNum(value)) return fallback;
  const abs = nf(decimals, decimals).format(Math.abs(value));
  if (Number(abs.replace(/\./g, "").replace(",", ".")) === 0) return `±${abs}`;
  return `${value > 0 ? "+" : MINUS}${abs}`;
}

/** One coordinate with a dot decimal (international GIS convention). */
export function formatDegree(value: number | null | undefined, decimals = 4, fallback = "—"): string {
  if (!isNum(value)) return fallback;
  return value.toFixed(decimals);
}

/** A lat/lon pair, latitude first: "-7.8712, 112.5268". */
export function formatCoord(lat: number | null | undefined, lon: number | null | undefined, decimals = 4): string {
  return `${formatDegree(lat, decimals)}, ${formatDegree(lon, decimals)}`;
}

/** A UTM metre value without grouping: 668421.5 → "668421" (EPSG:32749). */
export function formatUtm(value: number | null | undefined, fallback = "—"): string {
  if (!isNum(value)) return fallback;
  return Math.round(value).toString();
}
