import { useEffect, useId, useMemo, useRef, useState } from "react";
import bbox from "@turf/bbox";
import { toast } from "@/components";
import { FIT_PADDING } from "@/config/map";
import { cx } from "@/lib/cx";
import { useDesa } from "./data";
import { useMap } from "./MapContext";
import { score, searchItems } from "./search";

export const desaNotFound = (name: string) => `Desa '${name}' tidak ditemukan.`;

/**
 * "Cari desa" (SR-01): a combobox over the 24 villages. Enter or a click fits the map to the village
 * (padding 40 px). Arrow keys move through the list; Escape clears it.
 */
export function VillageSearch() {
  const map = useMap();
  const desa = useDesa();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo(
    () => (desa.data?.features ?? []).map((f) => ({ id: f.properties.id, name: f.properties.NAMOBJ, kecamatan: f.properties.WADMKC, feature: f })),
    [desa.data],
  );
  const results = useMemo(() => (q.trim() ? searchItems(q, items) : []), [q, items]);
  const showList = open && q.trim().length > 0;

  const choose = (i: number) => {
    const it = results[i];
    if (!it) return;
    const [w, s, e, n] = bbox(it.feature);
    map?.fitBounds([w, s, e, n], { padding: FIT_PADDING });
    setQ(it.name);
    setOpen(false);
  };

  // EC-15: ?desa=<name> opens on that village; an unknown name is ignored with a notice.
  // Read once at mount: the URL sync rewrites the query string after the map loads.
  const [desaParam] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("desa")));
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current || !desaParam || !map || !items.length) return;
    handled.current = true;
    const hit = items.find((it) => score(desaParam, it.name) >= 90);
    if (!hit) {
      toast({ title: desaNotFound(desaParam), tone: "warning", duration: 4000 });
      return;
    }
    const [w, s, e, n] = bbox(hit.feature);
    map.fitBounds([w, s, e, n], { padding: FIT_PADDING, animate: false });
    setQ(hit.name);
  }, [desaParam, map, items]);

  return (
    <div className="relative">
      <label htmlFor={`${listId}-input`} className="sr-only">
        Cari desa atau kelurahan
      </label>
      <div className="relative">
        <svg aria-hidden="true" viewBox="0 0 20 20" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <circle cx="9" cy="9" r="5.25" />
          <path d="m13 13 3.5 3.5" />
        </svg>
        <input
          ref={inputRef}
          id={`${listId}-input`}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && results[active] ? `${listId}-${results[active].id}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={desa.isError ? "Daftar desa belum tersedia" : "Cari desa"}
          disabled={desa.isError}
          value={q}
          onChange={(e) => {
            setQ(e.currentTarget.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(active);
            } else if (e.key === "Escape") {
              setQ("");
              setOpen(false);
            }
          }}
          className="h-9 w-full rounded-md border border-hairline bg-card pl-9 pr-3 text-[length:var(--text-md)] text-ink placeholder:text-ink-faint transition-colors duration-micro ease-out hover:border-ink-faint disabled:bg-sunken"
        />
      </div>

      <ul
        id={listId}
        role="listbox"
        aria-label="Desa dan kelurahan"
        hidden={!showList}
        className="absolute inset-x-0 top-full z-20 m-0 mt-1 max-h-72 list-none overflow-auto rounded-md border border-hairline bg-card p-1 shadow-panel"
      >
        {results.length === 0 ? (
          <li className="px-3 py-2 text-[length:var(--text-sm)] text-ink-muted">Tidak ada desa yang cocok</li>
        ) : (
          results.map((r, i) => (
            <li
              key={r.id}
              id={`${listId}-${r.id}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
              onMouseEnter={() => setActive(i)}
              className={cx(
                "flex cursor-pointer items-baseline justify-between gap-3 rounded-sm px-3 py-2 text-[length:var(--text-md)]",
                i === active ? "bg-primary-tint text-primary" : "text-ink",
              )}
            >
              <span className="truncate font-medium">{r.name}</span>
              <span className="shrink-0 text-[length:var(--text-xs)] text-ink-muted">Kec. {r.kecamatan}</span>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
