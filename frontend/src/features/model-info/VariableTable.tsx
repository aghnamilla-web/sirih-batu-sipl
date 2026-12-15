import { Link, useNavigate } from "react-router-dom";
import { buttonClass } from "@/components";
import { cx } from "@/lib/cx";
import { dec, prepareMapForVariable, variableMapHref, type VariableRow } from "./data";

const ARAH_TEXT: Record<VariableRow["arah"][number]["arah"], string> = {
  menaikkan: "menaikkan indeks",
  menurunkan: "menurunkan indeks",
  campuran: "tidak searah",
  "tidak berpengaruh": "tidak berpengaruh",
  target: "variabel target",
};

/** The SHAP direction as an arrow in the SHAP tokens; "tidak searah" and "tidak berpengaruh" get none. */
function ArahMark({ arah }: { arah: VariableRow["arah"][number]["arah"] }) {
  if (arah !== "menaikkan" && arah !== "menurunkan") return null;
  const up = arah === "menaikkan";
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className={cx("size-3 shrink-0", up ? "text-[var(--shap-positive)]" : "text-[var(--shap-negative)]")}>
      <path d={up ? "M6 2 L10 8 H2 z" : "M6 10 L10 4 H2 z"} fill="currentColor" />
    </svg>
  );
}

/**
 * Variabel (PRD 4.5 point 7, MD-03, MD-05): 6 X + 1 Y, unit, range and source raster from the manifest,
 * the SHAP direction from the zonal pipeline, and a "Lihat di peta" link per variable.
 */
export function VariableTable({ rows, metode }: { rows: VariableRow[]; metode?: string }) {
  const navigate = useNavigate();
  return (
    <div>
      <div className="-mx-5 overflow-x-auto px-5">
        <table className="w-full min-w-[820px] border-collapse text-left text-[length:var(--text-sm)]" data-testid="variable-table">
          <caption className="sr-only">Variabel model: satuan, rentang nilai, raster sumber dan arah pengaruh SHAP</caption>
          <thead>
            <tr className="border-b border-hairline text-ink-muted">
              <th scope="col" className="py-2 pr-4 font-medium">Variabel</th>
              <th scope="col" className="py-2 pr-4 font-medium">Satuan</th>
              <th scope="col" className="py-2 pr-4 font-medium">Rentang</th>
              <th scope="col" className="py-2 pr-4 font-medium">Sumber</th>
              <th scope="col" className="py-2 pr-4 font-medium">Arah pengaruh (SHAP)</th>
              <th scope="col" className="py-2 font-medium"><span className="sr-only">Peta</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const href = variableMapHref(r.layerId);
              return (
                <tr key={r.layerId} className="border-b border-hairline align-top last:border-b-0" data-variable={r.layerId} data-peran={r.peran}>
                  <th scope="row" className="py-3 pr-4 font-medium text-ink">
                    {r.nama}
                    <span className="ml-2 rounded-sm border border-hairline px-1.5 text-[length:var(--text-2xs)] font-medium text-ink-muted">{r.peran}</span>
                  </th>
                  <td className="py-3 pr-4 text-ink" data-testid="satuan">{r.satuan}</td>
                  <td className="py-3 pr-4 tabular-nums text-ink" data-testid="rentang">{r.rentang}</td>
                  <td className="py-3 pr-4 font-mono text-[length:var(--text-xs)] text-ink-muted">{r.sumber}</td>
                  <td className="py-3 pr-4">
                    <ul className="m-0 flex list-none flex-col gap-1 p-0">
                      {r.arah.map((a) => (
                        <li key={a.label} className="flex items-center gap-1.5 text-ink" data-arah={a.arah}>
                          <ArahMark arah={a.arah} />
                          <span>
                            {r.arah.length > 1 ? `${a.label}: ` : ""}
                            {ARAH_TEXT[a.arah]}
                            {a.rho !== null ? <span className="whitespace-nowrap tabular-nums text-ink-muted"> (ρ {dec(a.rho, 2)})</span> : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="py-2 text-right">
                    <Link
                      to={href}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                        e.preventDefault();
                        prepareMapForVariable(r.layerId);
                        navigate(href);
                      }}
                      className={buttonClass("secondary", "sm")}
                      data-testid="lihat-di-peta"
                    >
                      Lihat di peta
                      {/* the accessible name starts with the visible text (WCAG 2.5.3), then names the variable */}
                      <span className="sr-only">: {r.nama}</span>
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {metode ? (
        <p className="m-0 mt-3 text-[length:var(--text-xs)] text-ink-muted">
          Arah pengaruh: korelasi peringkat antara nilai variabel di jendela dan nilai SHAP-nya ({metode}).
        </p>
      ) : null}
    </div>
  );
}
