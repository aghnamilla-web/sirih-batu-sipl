import logoDark from "@/assets/brand/logo-primary-dark.svg";
import { useApiStatus } from "./ApiStatus";

/**
 * Footer for the reading pages (not /peta, where the map fills the screen). A colophon block
 * on the ink surface (PRD 4.2.1, LP-09): logo-primary-dark, what the product is and is not,
 * the research data, the basemap attribution (verbatim), the year and the data version.
 */
export function Footer() {
  const { health } = useApiStatus();
  const year = new Date().getFullYear();
  return (
    <footer className="on-dark mt-auto border-t border-[color:var(--color-inverse-line)] bg-[var(--color-ink-surface)] text-[color:var(--color-text-inverse-muted)]">
      <div className="page-container grid grid-cols-1 gap-10 py-16 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-24">
        <div className="min-w-0">
          <img src={logoDark} alt="SIRIH-BATU" width={180} height={44} className="h-auto w-[180px]" />
          <p className="mt-4 max-w-[36ch] text-[length:var(--text-md)] leading-relaxed">
            Sistem Informasi Ruang Intervensi Hijau Kota Batu. Proyek penelitian akademis, bukan sistem resmi Pemerintah Kota Batu.
          </p>
        </div>

        <div className="min-w-0 space-y-4 text-[length:var(--text-sm)] leading-relaxed">
          <p>
            <span className="font-semibold text-ink-inverse">Data penelitian.</span> Raster lingkungan Kota Batu 30 m (elevasi, kemiringan lereng,
            NDVI, kepadatan penduduk, jarak ke jaringan jalan, tutupan lahan kelas ESRI), sebaran taman eksisting, serta batas administrasi desa
            dan kecamatan. Model 2D-CNN dan penjelasan SHAP berasal dari notebook penelitian CNN_Taman dan SHAP_Taman.
          </p>
          <p>
            <span className="font-semibold text-ink-inverse">Peta dasar.</span>{" "}
            {/* verbatim from PRD LP-09 (the tile provider's required credit): its separators stay as written */}
            © OpenFreeMap · © OpenMapTiles · Data © OpenStreetMap contributors
          </p>
          <p className="border-t border-[color:var(--color-inverse-line)] pt-4">
            © {year} SIRIH-BATU
            {health?.data_version ? (
              <>
                , versi data <span className="num text-ink-inverse">{health.data_version}</span>
              </>
            ) : null}
          </p>
        </div>
      </div>
    </footer>
  );
}
