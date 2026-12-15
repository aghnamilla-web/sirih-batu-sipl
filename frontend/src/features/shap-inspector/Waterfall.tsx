import { formatNumber, formatShap } from "@/lib/format";
import { physicalLine } from "./physical";
import type { InspectResponse } from "./types";
import { WF, waterfallModel } from "./waterfallModel";

/**
 * Local SHAP waterfall (IN-04, IN-05, IN-06): ten rows from base_value to prediksi.
 * Line 1 of a row is the label, the bar and the signed value; line 2 is the physical value.
 * SHAP values are right-aligned in JetBrains Mono with tabular figures, so digits never move between clicks.
 */
export function Waterfall({ shap }: { shap: NonNullable<InspectResponse["shap"]> }) {
  const m = waterfallModel(shap);
  const bx = m.x(m.base);
  const px = m.x(m.prediksi);
  const last = m.rows[m.rows.length - 1];
  const fontBody = { fontFamily: "var(--font-body)" };
  const fontMono = { fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" as const };

  return (
    <svg
      role="img"
      aria-labelledby="wf-title"
      viewBox={`0 0 ${WF.width} ${m.height}`}
      width="100%"
      // drawn at 1:1 so its 12 px text stays 12 px; on the wide bottom sheet it keeps that size, never stretched
      className="block h-auto max-w-[calc(var(--sidebar-right-w)-56px)]"
      data-testid="waterfall"
    >
      <title id="wf-title">
        {`Kontribusi SHAP dari base value ${formatNumber(m.base, 3)} ke prediksi ${formatNumber(m.prediksi, 3)}`}
      </title>

      {/* base value */}
      <line x1={bx} x2={bx} y1={WF.headH - 4} y2={m.height - WF.footH + 2} stroke="var(--shap-base)" strokeDasharray="2 3" />
      <text x={bx} y={12} textAnchor="middle" fontSize="11" fill="var(--color-text-secondary)" style={fontMono}>
        base {formatNumber(m.base, 3)}
      </text>

      {m.rows.map((r, i) => {
        const up = r.k.shap >= 0;
        const mid = r.y + 10;
        const next = m.rows[i + 1];
        return (
          <g key={r.k.fitur} data-fitur={r.k.fitur} data-shap={r.k.shap}>
            <text x={0} y={mid + 4} fontSize="12" fontWeight={500} fill="var(--color-text-primary)" style={fontBody}>
              {r.k.label}
            </text>
            <rect
              x={r.x0}
              y={mid - WF.barH / 2}
              width={r.x1 - r.x0}
              height={WF.barH}
              rx={2}
              fill={up ? "var(--shap-positive)" : "var(--shap-negative)"}
            />
            {next ? (
              <line x1={m.x(r.to)} x2={m.x(r.to)} y1={mid + WF.barH / 2} y2={next.y + 10 - WF.barH / 2} stroke="var(--hairline-edge)" />
            ) : null}
            <text x={WF.width} y={mid + 4} textAnchor="end" fontSize="12" fontWeight={500} fill="var(--color-text-primary)" style={fontMono}>
              {formatShap(r.k.shap)}
            </text>
            <text x={0} y={r.y + 30} fontSize="11" fill="var(--color-text-secondary)" style={fontMono}>
              {physicalLine(r.k)}
            </text>
          </g>
        );
      })}

      {/* prediksi */}
      <line x1={px} x2={px} y1={last.y + 10 + WF.barH / 2} y2={m.height - 14} stroke="var(--color-text-primary)" />
      <text
        x={Math.min(Math.max(px, m.barLeft + 40), m.barRight)}
        y={m.height - 2}
        textAnchor="middle"
        fontSize="11"
        fontWeight={600}
        fill="var(--color-text-primary)"
        style={fontMono}
      >
        prediksi {formatNumber(m.prediksi, 3)}
      </text>
    </svg>
  );
}
