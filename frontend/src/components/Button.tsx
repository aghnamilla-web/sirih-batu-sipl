import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { cx } from "@/lib/cx";

/**
 * Buttons (PRD 3.5). Primary: forest green fill, white text, hover --color-primary-hover.
 * Secondary: slate border and text. Quiet: text only, for toolbars.
 * States: default, hover, focus-visible, active, disabled, loading.
 */
export type ButtonVariant = "primary" | "secondary" | "quiet" | "inverse" | "accent";
export type ButtonSize = "lg" | "md" | "sm";

const base =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-body font-semibold select-none " +
  "transition-[background-color,border-color,color,transform] duration-micro ease-out " +
  "active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0 " +
  "aria-[busy=true]:cursor-progress";

const variants: Record<ButtonVariant, string> = {
  primary:
    "on-dark bg-primary text-ink-inverse hover:bg-primary-hover active:bg-primary disabled:hover:bg-primary",
  secondary:
    "border border-secondary text-secondary bg-card hover:bg-sunken active:bg-hairline disabled:hover:bg-card",
  quiet: "text-secondary hover:bg-sunken hover:text-ink active:bg-hairline disabled:hover:bg-transparent",
  // secondary on a dark surface (hero, closing band)
  inverse:
    "on-dark border border-ink-inverse text-ink-inverse bg-transparent hover:bg-[color:var(--color-inverse-hover)] " +
    "active:bg-[color:var(--color-inverse-active)] disabled:hover:bg-transparent",
  // the one call to action on a dark surface (landing hero, closing band): Leaf Accent fill, forest-green text (5:1)
  accent:
    "on-dark bg-primary-accent text-primary hover:bg-[color:var(--color-primary-accent-hover)] hover:-translate-y-0.5 " +
    "active:translate-y-0 disabled:hover:bg-primary-accent disabled:hover:translate-y-0",
};

const sizes: Record<ButtonSize, string> = {
  lg: "h-11 px-5 text-[length:var(--text-base)]", // 44 px: marketing pages
  md: "h-9 px-4 text-[length:var(--text-md)]",
  sm: "h-8 px-3 text-[length:var(--text-sm)]",
};

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", extra?: string) {
  return cx(base, variants[variant], sizes[size], extra);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  loadingLabel?: string;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading = false, loadingLabel = "Memuat", icon, className, children, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {icon && !loading ? <span aria-hidden="true" className="-ml-0.5 inline-flex">{icon}</span> : null}
      {loading ? loadingLabel : children}
    </button>
  );
});

export interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function ButtonLink({ variant = "primary", size = "md", className, ...rest }: ButtonLinkProps) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />;
}
