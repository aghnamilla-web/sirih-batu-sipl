/**
 * Template narrative for one pixel (PRD 4.3.4).
 * The two largest positive and the one largest negative contributions with |SHAP| ≥ 0,02 become
 * one to three active sentences, worded from a feature dictionary: "Lereng landai (3,0°) menaikkan indeks +0,361."
 */
import { formatShap } from "@/lib/format";
import { quotedValue } from "@/features/shap-inspector/physical";
import type { Kontribusi } from "@/features/shap-inspector/types";

export const NARRATIVE_MIN_SHAP = 0.02;

type Phrase = (k: Kontribusi) => string;

const by = (v: number | null | undefined, steps: Array<[number, string]>, last: string) => {
  if (typeof v !== "number" || !Number.isFinite(v)) return last;
  for (const [limit, word] of steps) if (v < limit) return word;
  return last;
};

/** a land-cover channel: "kawasan terbangun" when it fills much of the window, "minimnya …" when it is nearly absent */
const cover = (many: string, few: string, some: string): Phrase => (k) =>
  k.nilai_jendela >= 0.5 ? many : k.nilai_jendela < 0.1 ? few : some;

/** The feature dictionary. Words describe the value, so the same feature can raise or lower the index. */
const DICTIONARY: Record<string, Phrase> = {
  Slope: (k) => by(k.nilai_titik, [[8, "lereng landai"], [25, "lereng sedang"]], "lereng curam"),
  RD: (k) => by(k.nilai_titik, [[100, "dekat jalan"], [500, "agak jauh dari jalan"]], "jauh dari jalan"),
  Elevasi: (k) => by(k.nilai_titik, [[1000, "elevasi rendah"], [1500, "elevasi menengah"]], "elevasi tinggi"),
  NDVI: (k) => by(k.nilai_titik, [[0.2, "vegetasi jarang"], [0.4, "vegetasi sedang"]], "vegetasi rapat"),
  PD: (k) => by(k.nilai_titik, [[50, "penduduk jarang"], [150, "kepadatan penduduk sedang"]], "penduduk padat"),
  LC_Built_Area: cover("kawasan terbangun", "minimnya kawasan terbangun", "sebagian kawasan terbangun"),
  LC_Tree: cover("tutupan pohon yang luas", "minimnya tutupan pohon", "sebagian tutupan pohon"),
  LC_Crops: cover("lahan pertanian yang luas", "minimnya lahan pertanian", "sebagian lahan pertanian"),
  LC_Rangeland: cover("semak dan rumput yang luas", "minimnya semak dan rumput", "sebagian semak dan rumput"),
  LC_Bare_Ground: cover("lahan terbuka yang luas", "minimnya lahan terbuka", "sebagian lahan terbuka"),
  LC_Water: cover("badan air yang luas", "tidak adanya badan air", "sebagian badan air"),
  LC_Flooded_Vegetation: cover("vegetasi tergenang yang luas", "tidak adanya vegetasi tergenang", "sebagian vegetasi tergenang"),
};

/** "lereng landai (3,0°)" — the label is used when the dictionary has no entry */
export function describe(k: Kontribusi): string {
  const word = DICTIONARY[k.fitur]?.(k) ?? k.label.toLowerCase();
  return `${word} (${quotedValue(k)})`;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The 2 + 1 contributions the narrative speaks about, in that order. */
export function narrativePicks(kontribusi: Kontribusi[]): { up: Kontribusi[]; down: Kontribusi | null } {
  const strong = kontribusi.filter((k) => Math.abs(k.shap) >= NARRATIVE_MIN_SHAP);
  const up = strong.filter((k) => k.shap > 0).sort((a, b) => b.shap - a.shap).slice(0, 2);
  const down = strong.filter((k) => k.shap < 0).sort((a, b) => a.shap - b.shap)[0] ?? null;
  return { up, down };
}

/** One to three sentences; empty when no contribution reaches the threshold. */
export function buildNarrative(kontribusi: Kontribusi[]): string[] {
  const { up, down } = narrativePicks(kontribusi);
  const out: string[] = [];
  if (up.length === 2) {
    out.push(`${capital(describe(up[0]))} menaikkan indeks ${formatShap(up[0].shap)}.`);
    out.push(`${capital(describe(up[1]))} juga menaikkannya ${formatShap(up[1].shap)}.`);
  } else if (up.length === 1) {
    out.push(`${capital(describe(up[0]))} menaikkan indeks ${formatShap(up[0].shap)}.`);
  }
  if (down) out.push(`${capital(describe(down))} menurunkan indeks ${formatShap(down.shap)}.`);
  return out;
}
