import type { ReactNode } from "react";
import { ChartFrame, ChartTooltip, DataTable, TipLine, useRoving, useWidth, type Tip } from "@/features/dashboard/ChartFrame";
import { formatInt } from "@/lib/format";
import { cx } from "@/lib/cx";
import { blockAuc, dec, pct, type ModelInfoCard } from "./data";

const SOURCE = "Sumber: kartu model (model_card.json), sel uji akhir CNN_Taman.ipynb";

/** The test-set metrics of PRD 2.3.2, CNN beside the Random Forest baseline. */
export function MetricsTable({ card }: { card: ModelInfoCard }) {
  const t = card.metrics.test;
  const rf = card.metrics.baseline_random_forest;
  const cv = card.metrics.spatial_cv;
  const none = "tidak diukur";
  const rows: [string, string, string][] = [
    ["ROC-AUC", dec(t.auc, 4), dec(rf.auc, 4)],
    [`Accuracy (ambang ${dec(t.threshold, 1)})`, dec(t.accuracy, 4), none],
    ["Precision, Taman", dec(t.taman.precision, 4), none],
    ["Recall, Taman", dec(t.taman.recall, 4), none],
    ["F1, Taman", dec(t.taman.f1, 4), none],
    ["Precision / Recall / F1, Background", `${dec(t.background.precision, 4)} / ${dec(t.background.recall, 4)} / ${dec(t.background.f1, 4)}`, none],
    [`AUC Spatial Block CV (${cv.n_blocks_valid} dari ${cv.n_blocks} blok)`, `${dec(cv.auc_mean)} ± ${dec(cv.auc_std)}`, none],
  ];
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[520px] border-collapse text-left text-[length:var(--text-sm)]" data-testid="metrics-table">
        <caption className="sr-only">Metrik pada test set {formatInt(t.n)} sampel, 2D-CNN dan Random Forest</caption>
        <thead>
          <tr className="border-b border-hairline text-ink-muted">
            <th scope="col" className="py-2 pr-4 font-medium">Metrik (test set, n = {formatInt(t.n)})</th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">2D-CNN</th>
            <th scope="col" className="py-2 text-right font-medium">Random Forest</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, a, b], i) => (
            <tr key={k} className="border-b border-hairline last:border-b-0">
              <th scope="row" className="py-2.5 pr-4 font-medium text-ink">{k}</th>
              <td className={cx("num py-2.5 pr-4 text-right text-ink", i === 0 && "font-semibold")} data-metric={i === 0 ? "auc" : undefined}>{a}</td>
              <td className={cx("py-2.5 text-right", b === none ? "text-ink-muted" : "num text-ink")}>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 mt-3 text-[length:var(--text-xs)] text-ink-muted">
        Random Forest ({formatInt(rf.n_estimators)} pohon, kedalaman maksimum {rf.max_depth}) hanya melihat {rf.features}, tanpa konteks jendela.
      </p>
    </div>
  );
}

/** Confusion matrix at the 0.5 threshold. Shade = share of the actual class, in one neutral hue. */
export function ConfusionMatrix({ card }: { card: ModelInfoCard }) {
  const cm = card.metrics.confusion_matrix;
  const labels = cm.labels.map((l) => (l === "Background" ? "Latar" : l));
  const totals = cm.matrix.map((r) => r.reduce((a, b) => a + b, 0));
  const meaning = [
    ["latar benar", "latar diprediksi taman"],
    ["taman terlewat", "taman benar"],
  ];
  return (
    <div data-testid="confusion">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] gap-[2px] text-[length:var(--text-sm)]">
        <div />
        {labels.map((l) => (
          <div key={l} className="px-2 pb-1 text-center text-ink-muted">Prediksi {l.toLowerCase()}</div>
        ))}
        {cm.matrix.map((row, r) => (
          <Row key={r}>
            <div className="flex items-center pr-3 text-ink-muted">Aktual {labels[r].toLowerCase()}</div>
            {row.map((v, c) => {
              const share = totals[r] ? v / totals[r] : 0;
              const dark = share >= 0.5;
              return (
                <div
                  key={c}
                  data-cell={`${r}${c}`}
                  className={cx("flex min-h-[88px] flex-col items-center justify-center rounded-[4px] px-2 py-3 text-center", dark ? "text-ink-inverse" : "text-ink")}
                  style={{ background: `color-mix(in srgb, var(--color-secondary) ${Math.round(12 + share * 76)}%, var(--color-surface-card))` }}
                >
                  <span className="num text-[length:var(--text-xl)] font-semibold">{formatInt(v)}</span>
                  <span className={cx("text-[length:var(--text-xs)]", dark ? "text-ink-inverse" : "text-ink-muted")}>
                    {meaning[r][c]}, {pct(share)}
                  </span>
                </div>
              );
            })}
          </Row>
        ))}
      </div>
      <p className="m-0 mt-3 text-[length:var(--text-xs)] text-ink-muted">
        Persentase dihitung dari jumlah sampel aktual tiap baris. Ambang {dec(card.metrics.test.threshold, 1)}.
      </p>
    </div>
  );
}
const Row = ({ children }: { children: ReactNode }) => <>{children}</>;

/** ROC: the card holds the AUC only, so the curve is not drawn (PRD 4.5 point 5). */
export function RocNote({ card }: { card: ModelInfoCard }) {
  const roc = card.metrics.roc;
  return (
    <div className="flex flex-col gap-1 rounded-md border border-hairline px-4 py-3" data-testid="roc">
      <span className="text-[length:var(--text-sm)] text-ink-muted">ROC-AUC test set</span>
      <span className="num text-[length:var(--text-2xl)] font-semibold text-ink">{dec(card.metrics.test.auc, 4)}</span>
      <span className="text-[length:var(--text-xs)] text-ink-muted">
        {roc ? "Kurva ROC tersedia di kartu model." : "Titik kurva ROC tidak disimpan pipeline, sehingga hanya nilai AUC yang ditampilkan."}
      </span>
    </div>
  );
}

/* ---------------------------------------------------------------- AUC per spatial block */

const ROW_H = 32;
const LABEL_W = 64;
const VAL_W = 44; // room right of the longest bar for its value

/** AUC of every spatial block, a bar from 0 to 1, the CV mean as a dashed line and ±1 SD as a band. */
export function BlockAucChart({ card }: { card: ModelInfoCard }) {
  const cv = card.metrics.spatial_cv;
  const rows = blockAuc(cv);
  const valid = rows.filter((r): r is { blok: number; auc: number } => r.auc !== null);
  const { active, setActive, onKeyDown, onBlur } = useRoving(valid.length);
  const [ref, width] = useWidth<HTMLDivElement>();
  const x = (v: number) => `${v * 100}%`;
  const lo = Math.max(0, cv.auc_mean - cv.auc_std);
  const hi = Math.min(1, cv.auc_mean + cv.auc_std);
  const on = active === null ? null : valid[active];
  const plotW = Math.max(0, width - LABEL_W - VAL_W);
  const tip: Tip | null = on
    ? {
        x: LABEL_W + on.auc * plotW,
        y: rows.indexOf(on) * ROW_H + 8,
        content: (
          <>
            <div className="mb-1 font-medium">Blok {on.blok}</div>
            <TipLine label="AUC" value={dec(on.auc)} />
            <TipLine label="Selisih dari rerata" value={`${on.auc >= cv.auc_mean ? "+" : "−"}${dec(Math.abs(on.auc - cv.auc_mean))}`} />
          </>
        ),
      }
    : null;

  return (
    <ChartFrame
      title="AUC per blok spasial"
      unit={`ROC-AUC, Spatial Block CV ${card.hyperparameters.cv_blocks.join(" × ")}, ${cv.n_blocks_valid} dari ${cv.n_blocks} blok valid`}
      source={SOURCE}
      note={`Garis putus: rerata ${dec(cv.auc_mean)}. Pita abu: ±1 simpangan baku (${dec(cv.auc_std)}). Blok tanpa taman tidak dapat dinilai.`}
      table={
        <DataTable
          caption="AUC per blok spasial"
          head={["Blok", "AUC"]}
          rows={rows.map((r) => [`Blok ${r.blok}`, r.auc === null ? "tidak valid" : dec(r.auc)])}
        />
      }
    >
      <div
        ref={ref}
        className="relative rounded-sm outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        tabIndex={0}
        role="group"
        aria-label="AUC per blok spasial. Gunakan tombol panah untuk membaca tiap blok."
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        data-testid="block-auc"
      >
        {/* mean ± SD band and the mean line, behind the bars */}
        <div className="pointer-events-none absolute top-0" style={{ left: LABEL_W, right: VAL_W, height: rows.length * ROW_H }}>
          <div className="absolute inset-y-0 bg-sunken" style={{ left: x(lo), width: `${(hi - lo) * 100}%` }} />
          <div className="absolute inset-y-0 border-l-2 border-dashed border-secondary" style={{ left: x(cv.auc_mean) }} data-testid="auc-mean" />
        </div>
        <ol className="relative m-0 list-none p-0">
          {rows.map((r) => {
            const vi = r.auc === null ? -1 : valid.findIndex((v) => v.blok === r.blok);
            const hot = on?.blok === r.blok;
            return (
              <li key={r.blok} className="flex items-center" style={{ height: ROW_H }} data-blok={r.blok}>
                <span className="shrink-0 text-[length:var(--text-sm)] text-ink-muted" style={{ width: LABEL_W }}>
                  Blok {r.blok}
                </span>
                {r.auc === null ? (
                  <span className="text-[length:var(--text-xs)] text-ink-muted">tidak valid, tanpa taman</span>
                ) : (
                  <span className="relative flex min-w-0 flex-1 items-center" style={{ paddingRight: VAL_W }}>
                    <span
                      onMouseEnter={() => setActive(vi)}
                      onMouseLeave={() => setActive(null)}
                      className={cx("block h-4 rounded-r-[4px] transition-colors duration-micro ease-out", hot ? "bg-ink" : "bg-secondary")}
                      style={{ width: x(r.auc) }}
                      data-testid="auc-bar"
                      data-value={r.auc}
                    />
                    <span className="num absolute ml-1 rounded-sm bg-card px-1 text-[length:var(--text-xs)] text-ink" style={{ left: `calc((100% - ${VAL_W}px) * ${r.auc})` }}>{dec(r.auc)}</span>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        <div className="relative mt-1 h-5 border-t border-hairline text-[length:var(--text-2xs)] text-ink-muted" style={{ marginLeft: LABEL_W, marginRight: VAL_W }}>
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <span key={t} className={cx("num absolute top-1", t === 0 ? "" : t === 1 ? "-translate-x-full" : "-translate-x-1/2")} style={{ left: x(t) }}>
              {dec(t, 2)}
            </span>
          ))}
        </div>
        <ChartTooltip tip={tip} />
      </div>
    </ChartFrame>
  );
}