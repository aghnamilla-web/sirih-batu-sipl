import { useEffect, useState } from "react";
import { cx } from "@/lib/cx";

export interface TocItem {
  id: string;
  label: string;
}

/** A section counts as being read once its top passes this share of the viewport height. */
const READING_LINE = 0.3;

/**
 * The section being read (MD-06): the last section whose top has passed the reading line.
 * IntersectionObserver reports crossings; the choice is made over all sections, so a fast scroll never skips one.
 */
export function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  const key = ids.join(",");
  useEffect(() => {
    setActive((a) => a ?? ids[0] ?? null);
    if (typeof IntersectionObserver === "undefined") return;
    const els = ids.map((i) => document.getElementById(i)).filter((e): e is HTMLElement => !!e);
    if (!els.length) return;
    const pick = () => {
      const line = window.innerHeight * READING_LINE;
      const doc = document.documentElement;
      // at the very bottom the last sections can never reach the line: the last one is being read
      if (window.scrollY + window.innerHeight >= doc.scrollHeight - 2) return setActive(els[els.length - 1].id);
      let current = els[0].id;
      for (const el of els) if (el.getBoundingClientRect().top <= line) current = el.id;
      setActive(current);
    };
    // the observer says when a section crosses the reading line; the choice is made over all sections
    const io = new IntersectionObserver(pick, {
      rootMargin: `0px 0px -${100 - READING_LINE * 100}% 0px`,
      threshold: [0, 1],
    });
    els.forEach((el) => io.observe(el));
    // reaching the page bottom crosses no section top, so that one case also listens to the scroll end
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const doc = document.documentElement;
        if (window.scrollY + window.innerHeight >= doc.scrollHeight - 2) pick();
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return active;
}

export function Toc({ items, active }: { items: TocItem[]; active: string | null }) {
  return (
    <nav aria-label="Daftar isi" data-testid="toc">
      <p className="m-0 mb-2 text-[length:var(--text-sm)] font-medium text-ink-muted">Daftar isi</p>
      <ol className="m-0 flex list-none flex-col gap-0.5 border-l border-hairline p-0">
        {items.map((it) => {
          const on = it.id === active;
          return (
            <li key={it.id}>
              <a
                href={`#${it.id}`}
                aria-current={on ? "location" : undefined}
                className={cx(
                  "-ml-px block border-l-2 py-1.5 pl-3 pr-2 text-[length:var(--text-sm)] transition-colors duration-micro ease-out",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary",
                  on ? "border-primary font-medium text-ink" : "border-transparent text-ink-muted hover:border-hairline hover:text-ink",
                )}
              >
                {it.label}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
