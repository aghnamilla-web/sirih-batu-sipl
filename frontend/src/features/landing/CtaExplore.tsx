import { ButtonLink } from "@/components";

/** The closing band (PRD 4.2.1, "CTA bawah"): the ink surface, one line, the way into the map. */
export function CtaExplore() {
  return (
    <section aria-labelledby="cta-title" className="on-dark bg-[var(--color-ink-surface)] py-[var(--section-gap)]">
      <div className="page-container flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h2 id="cta-title" className="max-w-[20ch] font-heading text-[length:var(--text-section)] font-bold text-ink-inverse">
            Klik satu titik, baca alasannya
          </h2>
          <p className="mt-4 max-w-[52ch] text-[length:var(--text-lead)] text-[color:var(--color-text-inverse-muted)]">
            Peta menampilkan indeks kesesuaian setiap piksel 30 m beserta variabel yang menaikkan dan menurunkannya.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <ButtonLink to="/peta" size="lg" variant="accent">
            Jelajahi WebGIS
          </ButtonLink>
          <ButtonLink to="/dashboard" size="lg" variant="inverse">
            Lihat Dashboard
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
