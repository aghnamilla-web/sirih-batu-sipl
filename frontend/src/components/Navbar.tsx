import { useEffect, useId, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import logoDark from "@/assets/brand/logo-primary-dark.svg";
import logoLight from "@/assets/brand/logo-primary-light.svg";
import { cx } from "@/lib/cx";
import { ApiStatus } from "./ApiStatus";

/**
 * Navbar (PRD 3.5): 56 px, white, a hairline below. logo-primary-light at 140 px.
 * Active tab: forest green text and a 2 px forest green line at the bottom edge.
 * On the landing page it starts transparent over the hero (logo-primary-dark, light text)
 * and turns white once the page scrolls past 40 px (PRD 4.2.1).
 * Under 768 px the links fold into one menu button.
 */
export const NAV_ITEMS = [
  { to: "/", label: "Beranda", end: true },
  { to: "/peta", label: "Peta", end: false },
  { to: "/dashboard", label: "Dashboard", end: false },
  { to: "/metodologi", label: "Metodologi", end: false },
] as const;

const OVERLAY_ROUTES = new Set(["/"]);
const SCROLL_SWITCH = 40;

function useOverlay(pathname: string) {
  const eligible = OVERLAY_ROUTES.has(pathname);
  const [top, setTop] = useState(() => (typeof window === "undefined" ? true : window.scrollY <= SCROLL_SWITCH));
  useEffect(() => {
    if (!eligible) return;
    const on = () => setTop(window.scrollY <= SCROLL_SWITCH);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [eligible]);
  return eligible && top;
}

const linkBase =
  "relative inline-flex h-full items-center px-3 text-[length:var(--text-sm)] font-medium transition-colors duration-micro ease-out " +
  "after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-sm after:opacity-0 after:transition-opacity after:duration-micro";

export function Navbar() {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  const overlay = useOverlay(pathname) && !open;

  const link = (isActive: boolean) =>
    cx(
      linkBase,
      overlay
        ? cx("text-[color:var(--color-text-inverse-muted)] hover:text-ink-inverse after:bg-primary-accent", isActive && "text-ink-inverse after:opacity-100")
        : cx("text-ink-muted hover:text-ink after:bg-primary", isActive && "text-primary hover:text-primary after:opacity-100"),
    );

  return (
    <header
      className={cx(
        "sticky top-0 z-40 border-b transition-colors duration-short ease-out",
        overlay ? "on-dark border-transparent bg-transparent" : "border-hairline bg-card",
      )}
    >
      <nav aria-label="Navigasi utama" className="flex h-navbar items-center gap-6 px-4 lg:px-6">
        <Link to="/" className="-ml-1 inline-flex shrink-0 items-center rounded-md p-1" aria-label="SIRIH-BATU, ke Beranda">
          <img src={overlay ? logoDark : logoLight} alt="" width={140} height={34} className="h-[34px] w-[140px]" />
        </Link>

        <ul className="m-0 hidden h-full list-none items-stretch p-0 md:flex">
          {NAV_ITEMS.map((item) => (
            <li key={item.to}>
              <NavLink to={item.to} end={item.end} className={({ isActive }) => link(isActive)}>
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>

        <div className="ml-auto flex items-center gap-3">
          <ApiStatus inverse={overlay} className="hidden sm:inline-flex" />
          <button
            type="button"
            className={cx(
              "inline-flex size-9 items-center justify-center rounded-md transition-colors duration-micro ease-out md:hidden",
              overlay
                ? "text-ink-inverse hover:bg-[color:var(--color-inverse-hover)] active:bg-[color:var(--color-inverse-active)]"
                : "text-secondary hover:bg-sunken active:bg-hairline",
            )}
            aria-expanded={open}
            aria-controls={menuId}
            aria-label={open ? "Tutup menu" : "Buka menu"}
            onClick={() => setOpen((v) => !v)}
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
            </svg>
          </button>
        </div>
      </nav>

      <div id={menuId} hidden={!open} className="border-t border-hairline md:hidden">
        <ul className="m-0 list-none space-y-0.5 p-2">
          {NAV_ITEMS.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cx(
                    "flex h-10 items-center rounded-md px-3 text-[length:var(--text-md)] font-medium transition-colors duration-micro ease-out",
                    isActive ? "bg-primary-tint text-primary" : "text-ink-muted hover:bg-sunken hover:text-ink",
                  )
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
        <ApiStatus className="px-5 pb-3 sm:hidden" />
      </div>
    </header>
  );
}
