import type { HTMLAttributes, ReactNode } from "react";
import type { KelasId } from "@/features/shap-inspector/types";
import { cx } from "@/lib/cx";

/**
 * Badges. Two kinds:
 * - <KelasBadge kelas={4}/>: the class colour itself as the fill (PRD 3.5), text from --class-N-text.
 *   Class 1 is pale sand, so it carries a hairline to hold its edge on white.
 * - <Badge tone="…">: quiet text on a tint, for status and meta. A 30 m pixel cell (2px square) marks the tone.
 */
export const KELAS_LABEL: Record<KelasId, string> = {
  1: "Tidak Sesuai",
  2: "Kurang Sesuai",
  3: "Cukup Sesuai",
  4: "Sangat Sesuai",
};

const kelasFill: Record<KelasId, string> = {
  1: "bg-kelas-1 text-kelas-text-1 border-hairline",
  2: "bg-kelas-2 text-kelas-text-2 border-transparent",
  3: "bg-kelas-3 text-kelas-text-3 border-transparent",
  4: "bg-kelas-4 text-kelas-text-4 border-transparent",
};

const shape = "inline-flex h-6 max-w-full items-center gap-1.5 rounded-sm border px-2 text-[length:var(--text-xs)] font-medium leading-none";

export function KelasBadge({ kelas, label, className, ...rest }: { kelas: KelasId; label?: ReactNode } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cx(shape, kelasFill[kelas], className)} {...rest}>
      <span className="num opacity-80">{kelas}</span>
      <span className="truncate">{label ?? KELAS_LABEL[kelas]}</span>
    </span>
  );
}

export type BadgeTone = "neutral" | "primary" | "success" | "warning" | "danger";

const toneText: Record<BadgeTone, string> = {
  neutral: "bg-sunken text-ink-muted border-transparent",
  primary: "bg-primary-tint text-primary border-transparent",
  success: "bg-[var(--status-success-surface)] text-status-success border-transparent",
  warning: "bg-[var(--status-warning-surface)] text-status-warning border-transparent",
  danger: "bg-[var(--status-danger-surface)] text-status-danger border-transparent",
};

const toneCell: Record<BadgeTone, string> = {
  neutral: "bg-ink-faint",
  primary: "bg-primary",
  success: "bg-status-success",
  warning: "bg-status-warning",
  danger: "bg-status-danger",
};

export function Badge({ tone = "neutral", cell = false, className, children, ...rest }: { tone?: BadgeTone; cell?: boolean } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cx(shape, toneText[tone], className)} {...rest}>
      {cell ? <PixelCell className={toneCell[tone]} /> : null}
      <span className="truncate">{children}</span>
    </span>
  );
}

/** The signature mark: one 30 m pixel, an 8 px square with the logo grid's 2 px radius. */
export function PixelCell({ className, size = 8 }: { className?: string; size?: 6 | 8 | 10 }) {
  const s = size === 6 ? "size-1.5" : size === 10 ? "size-2.5" : "size-2";
  return <span aria-hidden="true" className={cx("inline-block shrink-0 rounded-sm", s, className)} />;
}
