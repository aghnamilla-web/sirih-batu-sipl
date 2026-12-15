import { useId, useState } from "react";
import { cx } from "@/lib/cx";
import { flowDescription, type FlowNode } from "./data";

/**
 * Alur Metodologi (PRD 4.5 point 2, MD-04): a static SVG with a <title> and a <desc>, and the same flow as an
 * ordered list that is always in the DOM (visible after "Lihat sebagai teks"). Every figure comes from the card.
 *
 * Layout, four columns: the preparation runs along rows 1 and 2, the model (H) feeds a bus to the four outputs.
 */
const W = 200;
const H = 68;
const COL = [20, 260, 500, 740];
const ROW = [20, 140, 280, 400];
const VB_W = 960;
const VB_H = 488;

const POS: Record<string, [col: number, row: number]> = {
  A: [0, 0], B: [1, 0], C: [2, 0], D: [3, 0],
  E: [0, 1], F: [1, 1], G: [2, 1], H: [3, 1],
  I: [0, 2], J: [1, 2], K: [2, 2], M: [3, 2],
  L: [2, 3],
};

const cxOf = (c: number) => COL[c] + W / 2;

export function PipelineDiagram({ nodes }: { nodes: Record<string, FlowNode> }) {
  const id = useId();
  const [asText, setAsText] = useState(false);
  const steps = flowDescription(nodes);

  const busY = ROW[1] + H + 36;
  const links: string[] = [
    // row 1 and row 2, left to right
    ...[0, 1, 2].flatMap((c) => [`M${COL[c] + W} ${ROW[0] + H / 2} H${COL[c + 1] - 4}`, `M${COL[c] + W} ${ROW[1] + H / 2} H${COL[c + 1] - 4}`]),
    // D down and back to E
    `M${cxOf(3)} ${ROW[0] + H} V${ROW[0] + H + 26} H${cxOf(0)} V${ROW[1] - 4}`,
    // H down to the bus, the bus out to the four outputs
    `M${cxOf(3)} ${ROW[1] + H} V${busY} H${cxOf(0)}`,
    ...[0, 1, 2, 3].map((c) => `M${cxOf(c)} ${busY} V${ROW[2] - 4}`),
    // K to L
    `M${cxOf(2)} ${ROW[2] + H} V${ROW[3] - 4}`,
  ];

  return (
    <figure className="m-0">
      <div className="-mx-1 overflow-x-auto px-1" aria-hidden={asText || undefined} hidden={asText}>
        <svg
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          role="img"
          aria-labelledby={`${id}-t ${id}-d`}
          className="block h-auto w-full min-w-[720px]"
          data-testid="flow-diagram"
        >
          <title id={`${id}-t`}>Alur metodologi model 2D-CNN kesesuaian lokasi taman</title>
          <desc id={`${id}-d`}>{steps.join(" ")}</desc>
          <defs>
            <marker id={`${id}-a`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M0 0 L8 4 L0 8 z" fill="var(--color-text-tertiary)" />
            </marker>
          </defs>
          <g fill="none" stroke="var(--color-text-tertiary)" strokeWidth="1.5" strokeLinejoin="round">
            {links.map((d, i) => {
              // the bus line itself carries no arrow; every segment that ends on a box does
              const isBus = i === 7;
              return <path key={i} d={d} markerEnd={isBus ? undefined : `url(#${id}-a)`} />;
            })}
          </g>
          {Object.values(nodes).map((n) => {
            const [c, r] = POS[n.id];
            const x = COL[c];
            const y = ROW[r];
            const lh = 18;
            const top = y + H / 2 - ((n.lines.length - 1) * lh) / 2;
            return (
              <g key={n.id} data-node={n.id}>
                <rect
                  x={x}
                  y={y}
                  width={W}
                  height={H}
                  rx={8}
                  fill={n.tone === "result" ? "var(--color-surface-sunken)" : n.tone === "model" ? "var(--color-primary-tint)" : "var(--color-surface-card)"}
                  stroke={n.tone === "model" ? "var(--color-primary)" : "var(--color-border)"}
                  strokeWidth={n.tone === "model" ? 2 : 1}
                />
                <text
                  x={x + W / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize="14"
                  fill="var(--color-text-primary)"
                  style={{ fontFamily: "var(--font-body)" }}
                >
                  {n.lines.map((t, i) => (
                    <tspan key={i} x={x + W / 2} y={top + i * lh} fontWeight={i === 0 ? 600 : 400} fill={i === 0 ? undefined : "var(--color-text-secondary)"}>
                      {t}
                    </tspan>
                  ))}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <ol
        className={cx(asText ? "m-0 flex list-decimal flex-col gap-1.5 pl-5 text-[length:var(--text-sm)] text-ink" : "sr-only")}
        data-testid="flow-text"
      >
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>

      <figcaption className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[length:var(--text-xs)] text-ink-muted">
        <span>Angka pada diagram dibaca dari kartu model.</span>
        <button
          type="button"
          aria-pressed={asText}
          onClick={() => setAsText((v) => !v)}
          className="rounded-md px-2 py-1 text-[length:var(--text-sm)] font-medium text-secondary transition-colors duration-micro ease-out hover:bg-sunken hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {asText ? "Lihat diagram" : "Lihat sebagai teks"}
        </button>
      </figcaption>
    </figure>
  );
}
