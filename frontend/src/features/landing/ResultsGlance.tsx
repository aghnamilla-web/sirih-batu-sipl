import { Button, ButtonLink, KELAS_LABEL, PixelCell, Skeleton, SkeletonGroup } from "@/components";
import type { KelasId } from "@/features/shap-inspector/types";
import { formatHa, formatNumber } from "@/lib/format";
import { useKotaStats } from "./data";
import { MiniMap } from "./MiniMap";

/**
 * "Sekilas Hasil" (LP-07): the area of the four classes, in ha and %, from /stats?level=kota,
 * beside a static mini-map of the class layer. Darker is more suitable (PRD 3.6).
 */
const KELAS: KelasId[] = [4, 3, 2, 1];
const swatch: Record<KelasId, string> = {
  1: "bg-kelas-1 ring-1 ring-hairline",
  2: "bg-kelas-2",
  3: "bg-kelas-3",
  4: "bg-kelas-4",
};

export function ResultsGlance() {
  const q = useKotaStats();

  return (
    <section aria-labelledby="hasil-title" className="bg-canvas py-[var(--section-gap-l)]">
      <div className="page-container grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-24">
        <MiniMap className="mx-auto w-full max-w-[520px] lg:order-none" />

        <div className="min-w-0">
          <h2 id="hasil-title" className="font-heading text-[length:var(--text-section)] font-bold">
            Sekilas Hasil
          </h2>
          <p className="mt-4 max-w-[48ch] text-[length:var(--text-lead)] text-ink-muted">
            Luas tiap kelas kesesuaian di wilayah valid Kota Batu. Makin gelap, makin sesuai untuk taman baru.
          </p>

          <div className="mt-10">
            {q.isPending ? (
              <SkeletonGroup label="Memuat statistik kota">
                {KELAS.map((k) => (
                  <div key={k} className="flex items-center gap-4 border-b border-hairline py-4">
                    <Skeleton className="size-3" rounded="sm" />
                    <Skeleton className="h-4 w-32" rounded="sm" />
                    <Skeleton className="ml-auto h-4 w-24" rounded="sm" />
                  </div>
                ))}
              </SkeletonGroup>
            ) : q.isError || !q.data ? (
              <div role="alert" className="flex flex-wrap items-center gap-3 border-y border-hairline py-6 text-[length:var(--text-base)] text-ink-muted">
                <span>Statistik kota belum dapat dimuat.</span>
                <Button variant="secondary" size="sm" onClick={() => q.refetch()} loading={q.isFetching}>
                  Coba lagi
                </Button>
              </div>
            ) : (
              <table className="w-full border-collapse text-left">
                <caption className="sr-only">Luas kelas kesesuaian lokasi taman, Kota Batu</caption>
                <thead>
                  <tr className="border-b border-hairline text-[length:var(--text-sm)] text-ink-muted">
                    <th scope="col" className="pb-3 font-medium">Kelas</th>
                    <th scope="col" className="pb-3 text-right font-medium">Luas</th>
                    <th scope="col" className="pb-3 pl-6 text-right font-medium">Bagian</th>
                  </tr>
                </thead>
                <tbody>
                  {KELAS.map((k) => {
                    const c = q.data.kelas[`${k}`];
                    return (
                      <tr key={k} className="border-b border-hairline">
                        <th scope="row" className="py-4 font-medium text-ink">
                          <span className="inline-flex items-center gap-3">
                            <PixelCell size={10} className={swatch[k]} />
                            {c?.label ?? KELAS_LABEL[k]}
                          </span>
                        </th>
                        <td className="num py-4 text-right text-[length:var(--text-md)] text-ink">{formatHa(c?.luas_ha)}</td>
                        <td className="num py-4 pl-6 text-right text-[length:var(--text-md)] text-ink-muted">{formatNumber(c?.persen, 1)} %</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" className="pt-4 text-[length:var(--text-sm)] font-medium text-ink-muted">Wilayah valid</th>
                    <td className="num pt-4 text-right text-[length:var(--text-md)] text-ink">{formatHa(q.data.luas_valid_ha)}</td>
                    <td className="num pt-4 pl-6 text-right text-[length:var(--text-md)] text-ink-muted">100 %</td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>

          <ButtonLink to="/dashboard" variant="secondary" className="mt-8">
            Buka Dashboard
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
