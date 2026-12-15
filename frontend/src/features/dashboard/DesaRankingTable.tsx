import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { formatNumber } from "@/lib/format";
import { cx } from "@/lib/cx";
import { useMapStore } from "@/stores/useMapStore";
import { CSV_BOM, downloadBlob } from "@/features/shap-inspector/exportCsv";
import type { DesaItem } from "./data";

export type SortKey = "nama" | "kecamatan" | "kandidat" | "sangat" | "indeks" | "faktor";
export type SortDir = "asc" | "desc";

interface Column {
  key: SortKey;
  label: string;
  numeric: boolean;
  value: (d: DesaItem) => number | string;
  show: (d: DesaItem) => string;
}

export const COLUMNS: Column[] = [
  { key: "nama", label: "Desa", numeric: false, value: (d) => d.nama, show: (d) => d.nama },
  { key: "kecamatan", label: "Kecamatan", numeric: false, value: (d) => d.kecamatan, show: (d) => d.kecamatan },
  { key: "kandidat", label: "Kandidat (ha)", numeric: true, value: (d) => d.kandidat.luas_ha, show: (d) => formatNumber(d.kandidat.luas_ha, 2) },
  { key: "sangat", label: "Sangat Sesuai (%)", numeric: true, value: (d) => d.kelas["4"].persen, show: (d) => formatNumber(d.kelas["4"].persen, 1) },
  { key: "indeks", label: "Indeks rerata", numeric: true, value: (d) => d.indeks.mean, show: (d) => formatNumber(d.indeks.mean, 3) },
  { key: "faktor", label: "Faktor dominan", numeric: false, value: (d) => d.faktor_dominan?.label ?? "", show: (d) => d.faktor_dominan?.label ?? "tidak ada" },
];

/** DB-03 default: candidate area (class 4, not an existing park), largest first. */
export const DEFAULT_SORT: { key: SortKey; dir: SortDir } = { key: "kandidat", dir: "desc" };

export function sortDesa(rows: DesaItem[], key: SortKey, dir: SortDir): DesaItem[] {
  const col = COLUMNS.find((c) => c.key === key)!;
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = col.value(a);
    const vb = col.value(b);
    const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "id");
    return c !== 0 ? sign * c : a.nama.localeCompare(b.nama, "id");
  });
}

/** DB-04: the map opens on the village with the class layer on. */
export const desaHref = (nama: string) => `/peta?desa=${encodeURIComponent(nama)}`;
export function prepareMapForDesa() {
  useMapStore.getState().setVisible("cnn-kelas", true);
}

/* ---------------------------------------------------------------- CSV (DB-08) */

const num = (v: number, d: number) => (Number.isFinite(v) ? v.toFixed(d).replace(".", ",") : "");
const cell = (v: string) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function buildDesaCsv(rows: DesaItem[]): string {
  const head = [
    "peringkat",
    "desa",
    "kecamatan",
    "kandidat_ha",
    "kandidat_persen",
    "sangat_sesuai_ha",
    "sangat_sesuai_persen",
    "cukup_sesuai_ha",
    "kurang_sesuai_ha",
    "tidak_sesuai_ha",
    "taman_eksisting_ha",
    "luas_valid_ha",
    "indeks_rerata",
    "faktor_dominan",
  ];
  const lines = rows.map((d, i) =>
    [
      String(i + 1),
      cell(d.nama),
      cell(d.kecamatan),
      num(d.kandidat.luas_ha, 2),
      num(d.kandidat.persen, 2),
      num(d.kelas["4"].luas_ha, 2),
      num(d.kelas["4"].persen, 2),
      num(d.kelas["3"].luas_ha, 2),
      num(d.kelas["2"].luas_ha, 2),
      num(d.kelas["1"].luas_ha, 2),
      num(d.taman_eksisting.luas_ha, 2),
      num(d.luas_valid_ha, 2),
      num(d.indeks.mean, 4),
      cell(d.faktor_dominan?.label ?? ""),
    ].join(";"),
  );
  return CSV_BOM + [head.join(";"), ...lines].join("\r\n") + "\r\n";
}

export function downloadDesaCsv(rows: DesaItem[], suffix?: string) {
  downloadBlob(new Blob([buildDesaCsv(rows)], { type: "text/csv;charset=utf-8" }), `sirih-batu-desa${suffix ? `-${suffix}` : ""}.csv`);
}

/* ---------------------------------------------------------------- table */

/**
 * Village ranking (DB-03, DB-04): sortable by every column (aria-sort on the header), candidate area first.
 * A row click, or the village link, opens the map on that village.
 */
export function DesaRankingTable({
  rows,
  sort,
  onSort,
}: {
  rows: DesaItem[];
  sort: { key: SortKey; dir: SortDir };
  onSort: (s: { key: SortKey; dir: SortDir }) => void;
}) {
  const navigate = useNavigate();
  const sorted = useMemo(() => sortDesa(rows, sort.key, sort.dir), [rows, sort.key, sort.dir]);
  const [hoverRow, setHoverRow] = useState<string | null>(null);
  const maxKandidat = Math.max(...rows.map((r) => r.kandidat.luas_ha), 1);

  const go = (d: DesaItem) => {
    prepareMapForDesa();
    navigate(desaHref(d.nama));
  };

  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left text-[length:var(--text-sm)]" data-testid="desa-table">
        <caption className="sr-only">Peringkat desa menurut luas kandidat taman baru. Pilih nama desa untuk membukanya di peta.</caption>
        <thead>
          <tr className="border-b border-hairline">
            <th scope="col" className="w-10 py-2 pl-5 pr-2 text-right font-medium text-ink-muted">
              #
            </th>
            {COLUMNS.map((c) => {
              const active = sort.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                  className={cx("py-1 pr-2 font-medium", c.numeric && "text-right", c.key === "faktor" && "pr-5")}
                >
                  <button
                    type="button"
                    onClick={() => onSort({ key: c.key, dir: active ? (sort.dir === "asc" ? "desc" : "asc") : c.numeric ? "desc" : "asc" })}
                    className={cx(
                      "inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 transition-colors duration-micro ease-out hover:bg-sunken active:bg-hairline",
                      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary",
                      c.numeric && "flex-row-reverse",
                      active ? "text-ink" : "text-ink-muted",
                    )}
                  >
                    {c.label}
                    <svg aria-hidden="true" viewBox="0 0 12 12" className={cx("size-3", active ? "opacity-100" : "opacity-0")} fill="currentColor">
                      <path d={sort.dir === "asc" || !active ? "M6 3 10 8H2z" : "M6 9 2 4h8z"} />
                    </svg>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((d, i) => (
            <tr
              key={d.id}
              onClick={() => go(d)}
              onMouseEnter={() => setHoverRow(d.id)}
              onMouseLeave={() => setHoverRow(null)}
              className={cx("cursor-pointer border-b border-hairline transition-colors duration-micro last:border-b-0", hoverRow === d.id && "bg-sunken")}
              data-desa={d.id}
            >
              <td className="num py-2.5 pl-5 pr-2 text-right text-ink-muted">{i + 1}</td>
              {COLUMNS.map((c) =>
                c.key === "nama" ? (
                  <th key={c.key} scope="row" className="py-2.5 pr-2 pl-1.5 font-medium">
                    <Link
                      to={desaHref(d.nama)}
                      onClick={(e) => {
                        e.stopPropagation();
                        prepareMapForDesa();
                      }}
                      className="rounded-sm text-ink underline-offset-2 hover:text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      {d.nama}
                    </Link>
                  </th>
                ) : c.key === "kandidat" ? (
                  <td key={c.key} className="py-2.5 pr-2">
                    {/* the ranked figure with a thin bar of its share, so the column reads at a glance */}
                    <span className="flex items-center justify-end gap-2">
                      <span className="h-1 w-16 shrink-0 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
                        <span className="block h-full rounded-full bg-kelas-4" style={{ width: `${(d.kandidat.luas_ha / maxKandidat) * 100}%` }} />
                      </span>
                      <span className="num w-16 text-right text-ink">{c.show(d)}</span>
                    </span>
                  </td>
                ) : (
                  <td key={c.key} className={cx("py-2.5 pr-2 pl-1.5", c.numeric ? "num text-right text-ink" : "text-ink-muted", c.key === "faktor" && "whitespace-nowrap pr-5")}>
                    {c.show(d)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
