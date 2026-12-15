import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "@/lib/cx";

/**
 * Card: a white surface on the alabaster canvas, one hairline, radius 12.
 * SHAP charts always sit on a Card, never on the map (PRD 3.1 rule 3).
 * A Card never holds another Card: nest sections with <CardSection>.
 */
export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  title?: ReactNode;
  /** Small text under the title: the unit, the source, the period. */
  meta?: ReactNode;
  /** One control at the top right, such as a quiet button. */
  action?: ReactNode;
  padding?: "md" | "sm" | "none";
  as?: "section" | "article" | "div";
  elevated?: boolean;
}

const pad = { md: "p-5", sm: "p-4", none: "p-0" } as const;

export function Card({ title, meta, action, padding = "md", as: Tag = "section", elevated = false, className, children, ...rest }: CardProps) {
  const hasHead = title || meta || action;
  return (
    <Tag className={cx("min-w-0 rounded-lg border border-hairline bg-card", elevated && "shadow-panel", pad[padding], className)} {...rest}>
      {hasHead ? (
        <header className={cx("flex items-start justify-between gap-4", children ? "mb-4" : undefined)}>
          <div className="min-w-0">
            {title ? <h2 className="font-heading text-[length:var(--text-lg)] font-bold">{title}</h2> : null}
            {meta ? <p className="mt-1 text-[length:var(--text-sm)] text-ink-muted">{meta}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </header>
      ) : null}
      {children}
    </Tag>
  );
}

/** A divided block inside a Card: a hairline above, no second surface. */
export function CardSection({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx("-mx-5 mt-5 border-t border-hairline px-5 pt-5", className)} {...rest} />;
}

/**
 * A metric: label, a large mono figure, and an optional comparison line
 * (PRD 3.5: "ROC-AUC (Test 15%) / 0,921 / RF baseline 0,917"). Values come from the API, never from code.
 */
export function Metric({ label, value, note }: { label: ReactNode; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[length:var(--text-sm)] font-medium text-ink-muted">{label}</p>
      <p className="num mt-1 text-[length:var(--text-2xl)] leading-tight text-ink">{value}</p>
      {note ? <p className="mt-1 text-[length:var(--text-xs)] text-ink-faint">{note}</p> : null}
    </div>
  );
}
