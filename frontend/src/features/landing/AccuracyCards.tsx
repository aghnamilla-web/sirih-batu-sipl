import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button, Skeleton, SkeletonGroup } from "@/components";
import { formatInt, formatNumber, formatPercent } from "@/lib/format";
import { pickAccuracy, useModelCard } from "./data";

/**
 * "Akurasi Model" (LP-03, LP-04, LP-06). Every figure is read from /api/v1/model (rule G-5).
 * Four figures across the container, parted by vertical hairlines; each has its comparison line.
 * Loading: a skeleton in the same shape. Error: "Metrik belum dapat dimuat — Coba lagi".
 */
function Figure({ label, value, note }: { label: string; value: ReactNode; note: ReactNode }) {
  return (
    <div className="min-w-0 py-6 sm:px-6 lg:px-8 lg:first:pl-0">
      <dt className="text-[length:var(--text-md)] font-medium text-ink-muted">{label}</dt>
      <dd className="m-0">
        <span className="num block text-[length:var(--text-section)] leading-tight text-ink">{value}</span>
        <span className="mt-2 block text-[length:var(--text-sm)] text-ink-muted">{note}</span>
      </dd>
    </div>
  );
}

const grid = "grid grid-cols-1 divide-y divide-hairline border-y border-hairline sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0";

function FiguresSkeleton() {
  return (
    <SkeletonGroup label="Memuat metrik model" className={grid}>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="py-6 sm:px-6 lg:px-8 lg:first:pl-0">
          <Skeleton className="h-4 w-28" rounded="sm" />
          <Skeleton className="mt-3 h-10 w-36" rounded="sm" />
          <Skeleton className="mt-3 h-3 w-24" rounded="sm" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

export function AccuracyCards() {
  const q = useModelCard();
  const a = q.data ? pickAccuracy(q.data) : null;

  return (
    <section aria-labelledby="akurasi-title" className="border-y border-hairline bg-card py-[var(--section-gap)]">
      <div className="page-container">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <h2 id="akurasi-title" className="font-heading text-[length:var(--text-section)] font-bold">
              Akurasi Model
            </h2>
            <p className="mt-4 text-[length:var(--text-lead)] text-ink-muted">
              Uji akhir independen pada test set 15 %
              {a?.n != null ? (
                <>
                  , <span className="num">n = {formatInt(a.n)}</span>
                </>
              ) : null}
            </p>
          </div>
          <Link
            to="/metodologi"
            className="shrink-0 rounded-sm text-[length:var(--text-md)] font-semibold text-primary underline decoration-hairline decoration-2 underline-offset-4 transition-colors duration-micro ease-out hover:decoration-primary"
          >
            Lihat detail metodologi
          </Link>
        </div>

        <div className="mt-12">
          {q.isPending ? (
            <FiguresSkeleton />
          ) : q.isError || !a ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 border-y border-hairline py-8 text-[length:var(--text-base)] text-ink-muted">
              <span>Metrik belum dapat dimuat —</span>{" "}
              <Button variant="secondary" size="sm" onClick={() => q.refetch()} loading={q.isFetching} loadingLabel="Memuat">
                Coba lagi
              </Button>
            </div>
          ) : (
            <dl className={grid}>
              <Figure label="ROC-AUC" value={formatNumber(a.auc, 3)} note={<>Baseline Random Forest <span className="num">{formatNumber(a.rfAuc, 3)}</span></>} />
              <Figure label="Akurasi" value={formatPercent(a.accuracy)} note={<>Ambang <span className="num">{formatNumber(a.threshold, 1)}</span></>} />
              <Figure label="Recall kelas Taman" value={formatPercent(a.recallTaman)} note={<>F1 Taman <span className="num">{formatNumber(a.f1Taman, 3)}</span></>} />
              <Figure
                label="Spatial Block CV"
                value={
                  <>
                    {formatNumber(a.cvMean, 3)}
                    <span className="text-[length:var(--text-title)] text-ink-muted"> ± {formatNumber(a.cvStd, 3)}</span>
                  </>
                }
                note={<>AUC rata-rata, <span className="num">{formatInt(a.cvBlocks)}</span> blok wilayah</>}
              />
            </dl>
          )}
        </div>
      </div>
    </section>
  );
}
