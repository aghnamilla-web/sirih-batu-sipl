import type { CSSProperties, ReactNode } from "react";
import { cx } from "@/lib/cx";

/**
 * Skeleton: a placeholder in the shape of what is coming. It breathes in
 * opacity only (no shimmer sweep), and holds still under reduced motion.
 * Wrap a group in <SkeletonGroup label="…"> so screen readers hear one "loading" message.
 */
export function Skeleton({ className, style, rounded = "md" }: { className?: string; style?: CSSProperties; rounded?: "sm" | "md" | "lg" | "full" }) {
  const r = { sm: "rounded-sm", md: "rounded-md", lg: "rounded-lg", full: "rounded-full" }[rounded];
  return <span aria-hidden="true" className={cx("skeleton-shine block", r, className)} style={style} />;
}

/** Lines of text: the last one shorter, as a paragraph ends. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cx("block space-y-2", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className="h-3" rounded="sm" style={{ width: i === lines - 1 && lines > 1 ? "62%" : "100%" }} />
      ))}
    </span>
  );
}

export function SkeletonGroup({ label = "Memuat data", className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
