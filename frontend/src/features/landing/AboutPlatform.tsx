import { formatHa } from "@/lib/format";
import { useKotaStats } from "./data";

/**
 * "Tentang Platform" (PRD 4.2.2, copy kept as drafted). A split: the description and
 * the name on columns 1–6, three rows on what the platform reads on columns 7–12.
 * The existing-park area comes from /stats?level=kota; without it the sentence drops the number.
 */
const ROWS = [
  {
    title: "2D-CNN dengan konteks 450 × 450 m",
    text: "Model membaca jendela 15 × 15 piksel di sekitar setiap titik, bukan satu piksel saja.",
  },
  {
    title: "SHAP per piksel",
    text: "Setiap nilai di peta dapat dibuka untuk melihat variabel yang menaikkan atau menurunkannya.",
  },
  {
    title: "Berbasis unit desa dan kecamatan",
    text: "Luas tiap kelas kesesuaian dihitung untuk kota, kecamatan dan desa.",
  },
] as const;

export function AboutPlatform() {
  const stats = useKotaStats();
  const area = stats.data?.taman_eksisting?.luas_ha;

  return (
    <section aria-labelledby="tentang-title" className="bg-canvas py-[var(--section-gap)]">
      <div className="page-container grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-24">
        <div className="min-w-0">
          <h2 id="tentang-title" className="font-heading text-[length:var(--text-section)] font-bold">
            Tentang Platform
          </h2>
          <div className="mt-6 max-w-[62ch] space-y-5 text-[length:var(--text-base)] leading-relaxed text-ink-muted">
            <p>
              <strong className="font-semibold text-ink">SIRIH-BATU</strong> memetakan kesesuaian lokasi taman di seluruh Kota Batu pada
              resolusi 30 m. Model 2D-CNN membaca konteks lingkungan seluas 450 × 450 m di sekitar setiap titik: lereng, elevasi, NDVI,
              kepadatan penduduk, jarak ke jalan, dan tutupan lahan. Model mempelajari pola tersebut dari{" "}
              {area != null ? <span className="num text-ink">{formatHa(area)}</span> : "seluruh"} taman eksisting. Setiap angka di peta dapat
              dibuka: klik satu titik, lalu lihat variabel mana yang menaikkan atau menurunkan kesesuaiannya.
            </p>
            <p>
              <strong className="font-semibold text-ink">SIRIH</strong>, Sistem Informasi Ruang Intervensi Hijau, merujuk pada tanaman sirih yang
              merambat adaptif di permukaan keras. <strong className="font-semibold text-ink">BATU</strong> merujuk pada Kota Batu sekaligus
              permukaan terbangun yang perlu &ldquo;diselimuti&rdquo; ruang hijau.
            </p>
          </div>
        </div>

        <ul className="m-0 list-none self-center border-t border-hairline p-0">
          {ROWS.map((row) => (
            <li key={row.title} className="border-b border-hairline py-6">
              <h3 className="font-heading text-[length:var(--text-title)] font-bold">{row.title}</h3>
              <p className="mt-2 text-[length:var(--text-md)] leading-relaxed text-ink-muted">{row.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
