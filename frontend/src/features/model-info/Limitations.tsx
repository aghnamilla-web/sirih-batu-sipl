import { formatInt, formatNumber } from "@/lib/format";
import { aucRange, dec, type KotaMethod, type ModelInfoCard } from "./data";

/**
 * Keterbatasan (PRD 4.5 point 9): the five items the PRD names, each with its number from the API,
 * then the limits the model card itself records.
 */
export function limitationItems(card: ModelInfoCard, kota: KotaMethod | undefined): { id: string; title: string; text: string }[] {
  const bare = (card.global_shap_grid ?? card.global_shap).ranking.find((r) => r.fitur === "LC_Bare_Ground");
  const { lo, hi } = aucRange(card.metrics.spatial_cv);
  const taman = kota?.taman_eksisting;
  return [
    {
      id: "imbalance",
      title: "Ketimpangan kelas",
      text: taman
        ? `Taman eksisting hanya ${formatNumber(taman.persen, 1)} % dari wilayah valid (${formatInt(taman.piksel)} dari ${formatInt(kota?.piksel_valid)} piksel). ` +
          `Sampel diseimbangkan menjadi ${formatInt(card.samples.taman)} taman : ${formatInt(card.samples.background)} latar, dan kelas taman diberi bobot ${dec(card.class_weight["1"], 2)}.`
        : `Sampel diseimbangkan menjadi ${formatInt(card.samples.taman)} taman : ${formatInt(card.samples.background)} latar.`,
    },
    {
      id: "bare-ground",
      title: "Lahan terbuka tidak ada di taman",
      text:
        `Kanal LC_Bare_Ground tidak pernah muncul di taman eksisting, sehingga model tidak belajar darinya: rerata |SHAP| ` +
        `${formatNumber(bare?.mean_abs_shap ?? 0, 3)} (${formatNumber(bare?.pct ?? 0, 1)} % dari total).`,
    },
    {
      id: "imputasi",
      title: "Imputasi mean pada NoData",
      text: "Piksel NoData pada variabel kontinu diisi dengan rerata raster sebelum prediksi. Di tepi wilayah kajian, jendela konteks memuat nilai isian ini, sehingga indeks di tepi kurang dapat diandalkan.",
    },
    {
      id: "landcover",
      title: "Pergeseran origin LandCover (A1)",
      text: "Origin raster LandCover tidak sama dengan grid acuan. Pipeline menyelaraskannya secara geografis (resampling nearest) sehingga cocok dengan tensor pelatihan, tetapi batas kelas dapat bergeser hingga satu piksel.",
    },
    {
      id: "auc-blok",
      title: "AUC bervariasi antar-blok",
      text: `AUC per blok spasial berkisar ${dec(lo.auc, 2)} (blok ${lo.blok}) hingga ${dec(hi.auc, 2)} (blok ${hi.blok}). Kinerja model tidak seragam di seluruh kota.`,
    },
  ];
}

export function Limitations({ card, kota }: { card: ModelInfoCard; kota: KotaMethod | undefined }) {
  const items = limitationItems(card, kota);
  return (
    <div className="flex flex-col gap-6">
      <ol className="m-0 flex list-none flex-col p-0" data-testid="limitations">
        {items.map((it, i) => (
          <li key={it.id} className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 border-b border-hairline py-4 first:pt-0 last:border-b-0" data-limit={it.id}>
            <span className="num pt-0.5 text-[length:var(--text-sm)] text-ink-muted">{i + 1}</span>
            <div className="min-w-0">
              <h3 className="m-0 text-[length:var(--text-md)] font-semibold text-ink">{it.title}</h3>
              <p className="m-0 mt-1 max-w-[72ch] text-[length:var(--text-sm)] text-ink-muted">{it.text}</p>
            </div>
          </li>
        ))}
      </ol>
      {card.limitations?.length ? (
        <div>
          <h3 className="m-0 text-[length:var(--text-md)] font-semibold text-ink">Catatan dari kartu model</h3>
          <ul className="m-0 mt-2 flex list-disc flex-col gap-1 pl-5 text-[length:var(--text-sm)] text-ink-muted">
            {card.limitations.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
