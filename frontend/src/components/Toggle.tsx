import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cx } from "@/lib/cx";

/**
 * Toggle: a switch (role="switch"), for layer visibility in Phase 5.
 * Off: sunken track, slate border. On: forest green track. The knob moves by transform only.
 * The whole row is the hit target (≥ 36 px tall); the label is the switch's accessible name.
 */
export interface ToggleProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  hideLabel?: boolean;
}

export function Toggle({ checked, onCheckedChange, label, description, hideLabel = false, disabled, className, ...rest }: ToggleProps) {
  const labelId = useId();
  const descId = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      aria-describedby={description ? descId : undefined}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cx(
        "group flex min-h-9 w-full items-center gap-3 rounded-md px-2 text-left",
        "transition-colors duration-micro ease-out hover:bg-sunken active:bg-hairline",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent",
        className,
      )}
      {...rest}
    >
      <span
        aria-hidden="true"
        className={cx(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-short ease-out",
          checked ? "border-primary bg-primary" : "border-ink-faint bg-sunken group-hover:border-secondary",
        )}
      >
        <span
          className={cx(
            "size-3.5 rounded-full bg-card shadow-float transition-transform duration-short ease-out",
            checked ? "translate-x-[18px]" : "translate-x-[2px]",
          )}
        />
      </span>
      <span className={cx("min-w-0", hideLabel && "sr-only")}>
        <span id={labelId} className="block truncate text-[length:var(--text-sm)] font-medium text-ink">
          {label}
        </span>
        {description ? (
          <span id={descId} className="block text-[length:var(--text-xs)] text-ink-muted">
            {description}
          </span>
        ) : null}
      </span>
    </button>
  );
}
