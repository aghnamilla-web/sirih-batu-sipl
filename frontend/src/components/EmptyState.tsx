import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { mountFigure } from "@/vendor/hairline";

/**
 * EmptyState: what belongs here, and the one action that fills it.
 * The figure is Strata, a Hairline drawing: three map sheets on a board,
 * the top one a pixel grid with nothing lit. Pointing at a sheet lifts the
 * sheets above it. It is decorative (aria-hidden); the heading carries the meaning.
 */
export interface EmptyStateProps {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** "md" for a page or a card; "sm" for a panel such as the SHAP sidebar. */
  size?: "md" | "sm";
  figure?: boolean;
  className?: string;
}

export function EmptyState({ title, description, action, size = "md", figure = true, className }: EmptyStateProps) {
  return (
    <div className={cx("mx-auto flex max-w-md flex-col items-center text-center", size === "md" ? "py-10" : "py-6", className)}>
      {figure ? <StrataFigure className={size === "md" ? "w-60" : "w-44"} /> : null}
      <h2 className={cx("font-heading font-bold", size === "md" ? "mt-4 text-[length:var(--text-lg)]" : "mt-3 text-[length:var(--text-md)]")}>{title}</h2>
      {description ? (
        <p className={cx("mt-2 text-ink-muted", size === "md" ? "text-[length:var(--text-md)]" : "text-[length:var(--text-sm)]")}>{description}</p>
      ) : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}

function StrataFigure({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    try {
      return mountFigure(el, "strata");
    } catch (err) {
      // The figure is decoration: a failure must never take the page down.
      if (import.meta.env.DEV) console.warn(err);
      return undefined;
    }
  }, []);
  return <div ref={host} aria-hidden="true" className={cx("shrink-0", className)} />;
}
