import type { Config } from "tailwindcss";
import { fileURLToPath } from "node:url";

// Absolute globs: the content scan must not depend on the shell's working folder.
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url)).replace(/\\/g, "/");

// Every value is a CSS variable from src/styles/design-tokens.css (rule G-6).
// Sketch: PRD section 3.2. Additions below the sketch are marked.
export default {
  content: [here("./index.html"), here("./src/") + "**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "var(--color-primary)",
          accent: "var(--color-primary-accent)",
          hover: "var(--color-primary-hover)", // addition: PRD 3.5 button hover
          tint: "var(--color-primary-tint)", // addition: selected surface
        },
        secondary: "var(--color-secondary)",
        canvas: "var(--color-surface-canvas)",
        card: "var(--color-surface-card)",
        sunken: "var(--color-surface-sunken)", // addition: skeleton, track
        hairline: "var(--color-border)",
        ink: {
          DEFAULT: "var(--color-text-primary)",
          muted: "var(--color-text-secondary)",
          faint: "var(--color-text-tertiary)", // addition: third text role
          inverse: "var(--color-text-inverse)",
        },
        kelas: { 1: "var(--class-1)", 2: "var(--class-2)", 3: "var(--class-3)", 4: "var(--class-4)" },
        "kelas-text": { 1: "var(--class-1-text)", 2: "var(--class-2-text)", 3: "var(--class-3-text)", 4: "var(--class-4-text)" },
        shap: { pos: "var(--shap-positive)", neg: "var(--shap-negative)", base: "var(--shap-base)" },
        status: { success: "var(--status-success)", warning: "var(--status-warning)", danger: "var(--status-danger)" },
      },
      fontFamily: {
        logo: "var(--font-logo)",
        heading: "var(--font-heading)",
        body: "var(--font-body)",
        mono: "var(--font-mono)",
      },
      borderRadius: { sm: "var(--radius-sm)", md: "var(--radius-md)", lg: "var(--radius-lg)" },
      boxShadow: { panel: "var(--shadow-panel)", float: "var(--shadow-float)" },
      height: { navbar: "var(--navbar-h)" },
      width: { "sidebar-left": "var(--sidebar-left-w)", "sidebar-right": "var(--sidebar-right-w)" },
      maxWidth: { page: "var(--page-max-w)" },
      transitionTimingFunction: { out: "var(--ease-out)" },
      transitionDuration: { micro: "var(--dur-micro)", short: "var(--dur-short)" },
    },
  },
  plugins: [],
} satisfies Config;
