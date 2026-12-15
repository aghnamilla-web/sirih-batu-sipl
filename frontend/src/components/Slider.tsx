import { useId, type CSSProperties, type InputHTMLAttributes, type ReactNode } from "react";
import { cx } from "@/lib/cx";

/**
 * Slider: a native range input (keyboard, touch and screen readers for free),
 * styled in globals.css under `.range`. Used for layer opacity in Phase 5.
 * The value shows in mono beside the label; `format` turns it into text.
 */
export interface SliderProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange" | "size"> {
  label: ReactNode;
  value: number;
  onValueChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  format?: (value: number) => string;
  hideLabel?: boolean;
}

export function Slider({ label, value, onValueChange, min = 0, max = 100, step = 1, format = String, hideLabel = false, disabled, className, id, ...rest }: SliderProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const fill = max === min ? 0 : ((value - min) / (max - min)) * 100;
  const text = format(value);

  return (
    <div className={cx("min-w-0", disabled && "opacity-50", className)}>
      <div className={cx("mb-1 flex items-baseline justify-between gap-3", hideLabel && "sr-only")}>
        <label htmlFor={inputId} className="text-[length:var(--text-sm)] font-medium text-ink">
          {label}
        </label>
        <output htmlFor={inputId} className="num text-[length:var(--text-xs)] text-ink-muted">
          {text}
        </output>
      </div>
      <input
        id={inputId}
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={text}
        style={{ "--range-fill": `${fill}%` } as CSSProperties}
        onChange={(e) => onValueChange(Number(e.currentTarget.value))}
        {...rest}
      />
    </div>
  );
}
