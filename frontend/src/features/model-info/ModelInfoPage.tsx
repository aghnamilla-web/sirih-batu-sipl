import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button, EmptyState, PageHeader, Skeleton, SkeletonGroup, SkeletonText } from "@/components";
import { LAYER_GROUPS, LAYERS } from "@/config/layers";
import { apiUrl } from "@/lib/api";
import { formatInt } from "@/lib/format";
import { BlockAucChart, ConfusionMatrix, MetricsTable, RocNote } from "./AccuracySection";
import { CnnArchitecture, Hyperparameters } from "./CnnArchitecture";
import { Limitations } from "./Limitations";
import { PipelineDiagram } from "./PipelineDiagram";
import { Toc, useActiveSection, type TocItem } from "./Toc";
import { VariableTable } from "./VariableTable";
import { contextLabel, dec, downloadModelCard, flowNodes, pct, shapBackground, shapSamples, useModelInfo, variableRows, type ModelInfoCard } from "./data";

/** PRD 4.5 point 1, verbatim from the product owner (MD-01). Text, not a metric: it stays in the code. */
export const METODOLOGI =
  "Model ini mengevaluasi kelayakan ruang melalui analisis konteks lingkungan di sekitar setiap titik lokasi untuk mengekstraksi karakteristik morfologi khas dari taman eksisting, alih-alih menilai setiap unit lahan secara terisolasi. Dengan mengintegrasikan berbagai variabel spasial, model mengidentifikasi pola konfigurasi keruangan yang membedakan kawasan taman dari area perkotaan lainnya, disertai penyeimbangan proporsi sampel mengingat luas taman yang relatif terbatas. Setelah kemampuan generalisasinya tervalidasi lintas wilayah, pola acuan empiris tersebut diproyeksikan ke seluruh area kajian sehingga lahan non-taman dengan keserupaan karakteristik lingkungan tertinggi memperoleh indeks kesesuaian maksimal sebagai lokasi prioritas pengembangan taman baru.";

export const SECTIONS: TocItem[] = [
  { id: "ringkasan", label: "Ringkasan Metodologi" },
  { id: "alur", label: "Alur Metodologi" },
  { id: "arsitektur", label: "Arsitektur 2D-CNN" },
  { id: "hiperparameter", label: "Hiperparameter" },
  { id: "akurasi", label: "Akurasi" },
  { id: "interpretasi", label: "Interpretasi presence-only" },
  { id: "variabel", label: "Variabel" },
  { id: "shap", label: "SHAP" },
  { id: "keterbatasan", label: "Keterbatasan" },
  { id: "unduh", label: "Unduh" },
];
const label = (id: string) => SECTIONS.find((s) => s.id === id)?.label ?? id;

/**
 * Metodologi (PRD 4.5, Phase 8). Ten sections beside a sticky table of contents. Every number on the page is
 * read from /api/v1/model, /api/v1/layers or /api/v1/stats (rule G-5, MD-02).
 */
export default function ModelInfoPage() {
  const { card, catalog, kota, pending, error, refetch } = useModelInfo();
  // observe only once the sections are in the DOM (all three queries settled)
  const ready = !pending && !error && !!card && !!catalog;
  const active = useActiveSection(ready ? SECTIONS.map((s) => s.id) : []);

  return (
    <div className="page-container pb-16">
      <PageHeader title="Metodologi" lead="Data, model 2D-CNN dan cara SHAP menjelaskan setiap piksel." />
      {pending ? (
        <PageSkeleton />
      ) : error || !card || !catalog ? (
        <div className="rounded-lg border border-hairline bg-card" role="alert">
          <EmptyState
            title="Informasi model belum dapat dimuat"
            description="Kartu model atau katalog layer tidak merespons. Periksa koneksi ke API, lalu coba lagi."
            action={
              <Button variant="secondary" onClick={refetch}>
                Coba lagi
              </Button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[200px_minmax(0,1fr)] xl:gap-12" data-testid="model-info">
          <aside className="hidden lg:block">
            <div className="sticky top-[calc(var(--navbar-h)+24px)]">
              <Toc items={SECTIONS} active={active} />
            </div>
          </aside>
          <Content card={card} catalog={catalog} kota={kota} />
        </div>
      )}
    </div>
  );
}

function Section({ id, lead, children }: { id: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-[calc(var(--navbar-h)+24px)] border-t border-hairline pt-8 first:border-t-0 first:pt-0">
      <h2 id={`${id}-h`} className="m-0 font-heading text-[length:var(--text-xl)] font-bold leading-snug text-ink">
        {label(id)}
      </h2>
      {lead ? <p className="m-0 mt-2 max-w-[72ch] text-[length:var(--text-base)] text-ink-muted">{lead}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Content({ card, catalog, kota }: Pick<ReturnType<typeof useModelInfo>, "kota"> & { card: ModelInfoCard; catalog: NonNullable<ReturnType<typeof useModelInfo>["catalog"]> }) {
  const nodes = useMemo(() => flowNodes(card), [card]);
  const variables = useMemo(() => variableRows(card, catalog, kota), [card, catalog, kota]);
  const t = card.metrics.test;
  const cm = card.metrics.confusion_matrix;
  const gs = card.global_shap;
  const bg = shapBackground(gs.method);
  const ns = shapSamples(gs.method);
  const w = card.input.window_size;
  const nX = variables.filter((v) => v.peran === "X").length;
  const nY = variables.length - nX;

  return (
    <div className="flex min-w-0 flex-col gap-12">
      <Section id="ringkasan">
        <blockquote className="m-0 max-w-[72ch] border-l-2 border-primary pl-5 text-[length:var(--text-md)] leading-relaxed text-ink" data-testid="metodologi">
          {METODOLOGI}
        </blockquote>
      </Section>

      <Section id="alur" lead="Dari raster masukan sampai indeks kesesuaian dan penjelasan SHAP.">
        <PipelineDiagram nodes={nodes} />
      </Section>

      <Section id="arsitektur" lead={`Masukan berupa jendela ${w} × ${w} piksel (${contextLabel(card)}) dengan ${card.input.channels} kanal. Keluaran berupa satu nilai 0 sampai 1.`}>
        <CnnArchitecture card={card} />
      </Section>

      <Section id="hiperparameter">
        <Hyperparameters card={card} />
      </Section>

      <Section id="akurasi" lead={`Diukur pada test set ${formatInt(t.n)} sampel yang tidak pernah dipakai melatih, dan pada validasi silang per blok spasial.`}>
        <div className="flex flex-col gap-8">
          <MetricsTable card={card} />
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_220px]">
            <div>
              <h3 className="m-0 mb-3 text-[length:var(--text-md)] font-semibold text-ink">Confusion matrix</h3>
              <ConfusionMatrix card={card} />
            </div>
            <div className="xl:pt-9">
              <RocNote card={card} />
            </div>
          </div>
          <BlockAucChart card={card} />
        </div>
      </Section>

      <Section id="interpretasi">
        <div className="flex max-w-[72ch] flex-col gap-3 text-[length:var(--text-base)] leading-relaxed text-ink" data-testid="interpretasi">
          <p className="m-0">
            Precision Taman {dec(t.taman.precision)} berarti sebagian piksel latar yang diprediksi “taman” sebenarnya{" "}
            <strong className="font-semibold">mirip taman tetapi belum menjadi taman</strong>. Inilah yang dicari sebagai kandidat lokasi. Recall{" "}
            {dec(t.taman.recall)} menunjukkan model menangkap {pct(t.taman.recall)} taman eksisting yang belum pernah dilihatnya.
          </p>
          <p className="m-0 text-ink-muted">
            Pada confusion matrix, {formatInt(cm.fp)} sampel latar diprediksi taman. Dalam model presence-only, latar bukan berarti pasti bukan taman, sehingga
            sampel inilah yang paling dekat dengan karakter taman eksisting.
          </p>
        </div>
      </Section>

      <Section
        id="variabel"
        lead={`${nX} variabel X dan ${nY} variabel Y. Satuan, rentang dan raster sumber dibaca dari manifest data; arah pengaruh dihitung dari SHAP seluruh piksel.`}
      >
        <VariableTable rows={variables} metode={kota?.shap_arah?.metode} />
      </Section>

      <Section id="shap" lead="SHAP membagi selisih antara prediksi satu piksel dan base value menjadi kontribusi setiap variabel.">
        <div className="flex max-w-[72ch] flex-col gap-3 text-[length:var(--text-base)] leading-relaxed text-ink" data-testid="shap-text">
          <p className="m-0">
            Penjelas yang dipakai adalah GradientExplainer (expected gradients){bg !== null ? `, dengan ${formatInt(bg)} patch latih sebagai latar` : ""}
            {ns !== null ? ` dan ${formatInt(ns)} sampel per penjelasan` : ""}. Karena model membaca jendela {w} × {w} piksel, nilai SHAP satu variabel adalah
            jumlah (Σ) kontribusinya di seluruh jendela ({contextLabel(card)}), bukan hanya di piksel pusat.
          </p>
          <p className="m-0">
            Base value {dec(gs.base_value)} adalah rerata prediksi pada data latar. Prediksi sebuah piksel sama dengan base value ditambah jumlah semua nilai SHAP-nya.
          </p>
          <p className="m-0">
            Cara membaca waterfall di Inspector: mulai dari base value di bawah, setiap batang menggeser nilai ke kanan (menaikkan indeks) atau ke kiri
            (menurunkan indeks), dan batang teratas berakhir pada indeks piksel tersebut.{" "}
            <Link to="/peta" className="font-medium text-primary underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              Coba di peta
            </Link>
          </p>
        </div>
      </Section>

      <Section id="keterbatasan">
        <Limitations card={card} kota={kota} />
      </Section>

      <Section id="unduh" lead={`Versi model ${card.model_version}, data ${card.data_version}.`}>
        <Downloads card={card} />
      </Section>
    </div>
  );
}

function Downloads({ card }: { card: ModelInfoCard }) {
  const groups = LAYER_GROUPS.map((g) => ({ ...g, layers: LAYERS.filter((l) => l.group === g.id && l.source.type === "raster") })).filter((g) => g.layers.length);
  return (
    <div className="flex flex-col gap-6" data-testid="downloads">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => downloadModelCard(card)} data-testid="download-card">
          Unduh model_card.json
        </Button>
        <span className="text-[length:var(--text-sm)] text-ink-muted">Metrik, hiperparameter, arsitektur dan ranking SHAP dalam satu berkas.</span>
      </div>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        {groups.map((g) => (
          <div key={g.id}>
            <h3 className="m-0 text-[length:var(--text-sm)] font-medium text-ink-muted">{g.title}</h3>
            <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
              {g.layers.map((l) => (
                <li key={l.id}>
                  <a
                    href={apiUrl(`/download/${l.id}.tif`)}
                    download
                    className="text-[length:var(--text-sm)] font-medium text-primary underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    data-testid="download-cog"
                  >
                    {l.title}
                  </a>
                  <span className="ml-1.5 text-[length:var(--text-xs)] text-ink-muted">GeoTIFF COG</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="m-0 text-[length:var(--text-xs)] text-ink-muted">COG dalam EPSG:3857, resolusi {formatInt(card.input.resolution_m)} m.</p>
    </div>
  );
}

function PageSkeleton() {
  return (
    <SkeletonGroup label="Memuat informasi model">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[200px_minmax(0,1fr)] xl:gap-12">
        <div className="hidden flex-col gap-3 lg:flex">
          {SECTIONS.map((s) => (
            <Skeleton key={s.id} className="h-4 w-36" rounded="sm" />
          ))}
        </div>
        <div className="flex flex-col gap-6">
          <Skeleton className="h-6 w-56" rounded="sm" />
          <SkeletonText lines={4} />
          <Skeleton className="h-64 w-full" rounded="md" />
        </div>
      </div>
    </SkeletonGroup>
  );
}
