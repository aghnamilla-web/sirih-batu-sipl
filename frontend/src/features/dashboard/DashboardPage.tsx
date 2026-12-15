import { useId, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, EmptyState, PageHeader, Skeleton, SkeletonGroup } from "@/components";
import { ClassByKecamatanChart } from "./ClassByKecamatanChart";
import { DEFAULT_SORT, DesaRankingTable, downloadDesaCsv, sortDesa, type SortDir, type SortKey } from "./DesaRankingTable";
import { GlobalShapChart } from "./GlobalShapChart";
import { IndexHistogram } from "./IndexHistogram";
import { KpiRow } from "./KpiRow";
import { selectScope, useDashboardData } from "./data";

/**
 * Dashboard Statistik (PRD 4.4, Phase 7). Everything is fetched once; the district filter (?kec=) slices it on
 * the client, so the KPI, the three charts and the village table change together and at once (DB-05).
 */
export default function DashboardPage() {
  const { data, pending, error, refetch } = useDashboardData();
  const [params, setParams] = useSearchParams();
  const kec = params.get("kec");
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>(DEFAULT_SORT);
  const filterId = useId();

  const scope = useMemo(() => (data ? selectScope(data, kec) : null), [data, kec]);

  const setKec = (id: string) => {
    const next = new URLSearchParams(params);
    if (id) next.set("kec", id);
    else next.delete("kec");
    setParams(next, { replace: true });
  };

  const controls = (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor={filterId} className="text-[length:var(--text-sm)] font-medium text-ink-muted">
          Filter
        </label>
        <select
          id={filterId}
          value={scope?.kecamatanId ?? ""}
          onChange={(e) => setKec(e.target.value)}
          disabled={!data}
          className="h-9 min-w-[200px] rounded-md border border-hairline bg-card px-3 text-[length:var(--text-sm)] text-ink transition-colors duration-micro ease-out hover:border-[var(--hairline-edge)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
          data-testid="kec-filter"
        >
          <option value="">Semua Kecamatan</option>
          {data?.kecamatan.map((k) => (
            <option key={k.id} value={k.id}>
              Kecamatan {k.nama}
            </option>
          ))}
        </select>
      </div>
      <Button
        variant="secondary"
        disabled={!scope}
        onClick={() => scope && downloadDesaCsv(sortDesa(scope.desa, sort.key, sort.dir), scope.kecamatanId ?? undefined)}
      >
        Unduh CSV
      </Button>
    </div>
  );

  return (
    <div className="page-container pb-16">
      <PageHeader
        title="Dashboard Statistik"
        lead={scope ? `Luas kelas kesesuaian dan kandidat taman baru, ${scope.nama}.` : "Luas kelas kesesuaian dan kandidat taman baru."}
        action={controls}
      />

      {pending ? (
        <DashboardSkeleton />
      ) : error || !data || !scope ? (
        <div className="rounded-lg border border-hairline bg-card" role="alert">
          <EmptyState
            title="Statistik belum dapat dimuat"
            description="Layanan statistik tidak merespons. Periksa koneksi ke API, lalu coba lagi."
            action={
              <Button variant="secondary" onClick={refetch}>
                Coba lagi
              </Button>
            }
          />
        </div>
      ) : (
        <div className="flex flex-col gap-6" data-testid="dashboard" data-scope={scope.kecamatanId ?? "kota"}>
          <KpiRow kpi={scope.kpi} definisi={data.kota.kandidat.definisi} />
          {/* R-09: the index is resemblance, not land availability */}
          <p className="m-0 max-w-[72ch] text-[length:var(--text-sm)] text-ink-muted" data-testid="catatan">
            {data.kota.catatan}
          </p>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <ClassByKecamatanChart rows={scope.composition.rows} unit={scope.composition.unit} source={data.kota.sumber} className="lg:col-span-5" />
            {scope.histogram ? (
              <IndexHistogram
                histogram={scope.histogram}
                kelasLabel={Object.fromEntries(Object.entries(data.kota.kelas).map(([k, v]) => [Number(k), v.label]))}
                pixelHa={data.kota.luas_piksel_ha}
                source={data.kota.sumber}
                className="lg:col-span-7"
              />
            ) : (
              <div className="rounded-lg border border-hairline bg-card lg:col-span-7">
                <EmptyState title="Histogram belum tersedia" description="Distribusi indeks untuk wilayah ini tidak ada di data statistik." />
              </div>
            )}
            {/* the ranking is long: the importance chart keeps its own height and stays in view beside it */}
            <GlobalShapChart rows={scope.shap} source={data.kota.sumber} className="lg:sticky lg:top-6 lg:col-span-5 lg:self-start" />

            <section aria-labelledby="peringkat-title" className="min-w-0 rounded-lg border border-hairline bg-card p-5 lg:col-span-7">
              <header className="mb-4">
                <h2 id="peringkat-title" className="font-heading text-[length:var(--text-lg)] font-bold leading-snug text-ink">
                  Peringkat desa
                </h2>
                <p className="mt-1 text-[length:var(--text-sm)] text-ink-muted">
                  {scope.desa.length} desa, diurutkan menurut luas kandidat (ha). Pilih desa untuk membukanya di peta.
                </p>
              </header>
              <DesaRankingTable rows={scope.desa} sort={sort} onSort={setSort} />
              <p className="m-0 mt-4 border-t border-hairline pt-3 text-[length:var(--text-xs)] text-ink-muted">{data.kota.sumber}</p>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <SkeletonGroup label="Memuat statistik">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-lg border border-hairline bg-card px-5 py-4">
            <Skeleton className="h-4 w-28" rounded="sm" />
            <Skeleton className="mt-3 h-8 w-40" rounded="sm" />
            <Skeleton className="mt-2 h-4 w-24" rounded="sm" />
          </div>
        ))}
      </div>
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-lg border border-hairline bg-card p-5">
            <Skeleton className="h-5 w-56" rounded="sm" />
            <Skeleton className="mt-6 h-48 w-full" rounded="md" />
          </div>
        ))}
      </div>
    </SkeletonGroup>
  );
}
