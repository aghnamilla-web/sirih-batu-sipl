import { BASEMAPS } from "@/config/basemaps";
import { cx } from "@/lib/cx";
import { useMapStore } from "@/stores/useMapStore";

/** Basemap switcher (BM-01): three 64 × 48 thumbnails; the active one has a 2 px forest green border. */
export function BasemapSwitcher({ className }: { className?: string }) {
  const basemap = useMapStore((s) => s.basemap);
  const setBasemap = useMapStore((s) => s.setBasemap);

  return (
    <div role="radiogroup" aria-label="Peta dasar" className={cx("flex gap-1 rounded-lg border border-hairline bg-card p-1 shadow-float", className)}>
      {BASEMAPS.map((b) => {
        const active = b.id === basemap;
        return (
          <button
            key={b.id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={b.label}
            title={b.label}
            onClick={() => setBasemap(b.id)}
            className="group flex flex-col items-center gap-1 rounded-md p-1 transition-colors duration-micro ease-out hover:bg-sunken focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-color:var(--color-focus)] active:bg-sunken active:[&>img]:opacity-80"
          >
            <img
              src={b.thumbnail}
              alt=""
              width={64}
              height={48}
              className={cx(
                "block h-12 w-16 rounded-sm bg-sunken object-cover",
                active ? "outline outline-2 outline-primary" : "outline outline-1 outline-hairline group-hover:outline-ink-faint",
              )}
            />
            <span className={cx("text-[length:var(--text-2xs)] font-medium", active ? "text-primary" : "text-ink-muted")}>{b.short}</span>
          </button>
        );
      })}
    </div>
  );
}
