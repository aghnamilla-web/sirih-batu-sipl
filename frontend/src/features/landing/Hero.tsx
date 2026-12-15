import { useEffect, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import logoDark from "@/assets/brand/logo-primary-dark.svg";
import { ButtonLink } from "@/components";
import { contours, mountMaket } from "./maket";

/**
 * Hero (PRD 4.2.1, LP-01), after the reference landing (Data WebGIS/Contoh Landing Page SIRIH BATU.html),
 * in the PRD palette: the forest-green ground with contour lines, logo-primary-dark at 320 px (200 px below lg),
 * the copy on the left, and on the right an isometric maket of Kota Batu (maket.ts), both on the page grid,
 * so the model always fits whole inside its column. Below lg the maket follows the copy. The navbar sits over the top 56 px, transparent until the page scrolls.
 */
export function Hero() {
  const rings = useMemo(() => contours(120, 900, 17, 46, 1), []);

  return (
    <section
      aria-labelledby="hero-title"
      className="hero-maket on-dark relative isolate -mt-[var(--navbar-h)] flex overflow-hidden bg-primary lg:min-h-[clamp(640px,100svh,1200px)]"
    >
      <svg aria-hidden="true" viewBox="0 0 1440 860" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 -z-20 size-full">
        <g fill="none" stroke="var(--maket-kontur)">
          {rings.map((r) => (
            <path key={r.d} d={r.d} strokeWidth={r.major ? 1.9 : 1} />
          ))}
        </g>
      </svg>

      <div className="page-container grid content-center gap-8 pt-[calc(var(--navbar-h)+56px)] lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,560px)_minmax(0,1fr)] lg:items-center lg:gap-4 lg:py-[calc(var(--navbar-h)+40px)]">
        <div className="min-w-0">
          <img src={logoDark} alt="SIRIH-BATU" width={320} height={78} className="h-auto w-[200px] lg:w-[320px]" />
          <h1
            id="hero-title"
            className="mt-8 max-w-[18ch] font-logo text-[length:var(--text-display)] font-extrabold leading-[1.05] tracking-[0.02em] text-ink-inverse"
          >
            Sistem Informasi Ruang Intervensi Hijau Kota Batu
          </h1>
          <p className="mt-6 max-w-[33em] text-[length:var(--text-lead)] leading-relaxed text-[color:var(--color-text-inverse-muted)]">
            Temukan lokasi taman baru berbasis pola lingkungan taman eksisting — dipetakan per 30 m dan dapat diaudit per piksel.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3">
            <ButtonLink to="/peta" size="lg" variant="accent" className="group h-12 px-6">
              Jelajahi WebGIS
              <svg width="18" height="12" viewBox="0 0 20 12" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true" className="transition-transform duration-micro ease-out group-hover:translate-x-1">
                <path d="M0 6h18M13 1l5 5-5 5" />
              </svg>
            </ButtonLink>
            <Link
              to="/metodologi"
              className="group inline-flex min-h-11 items-center gap-2.5 rounded-sm font-semibold text-ink-inverse underline decoration-[1.5px] underline-offset-[6px]"
            >
              Pelajari Metodologi
              <svg width="20" height="12" viewBox="0 0 20 12" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="transition-transform duration-micro ease-out group-hover:translate-x-1">
                <path d="M0 6h18M13 1l5 5-5 5" />
              </svg>
            </Link>
          </div>
        </div>

        <Maket />
      </div>
    </section>
  );
}

function Maket() {
  const canvas = useRef<HTMLCanvasElement>(null);
  // held in a ref, so a new navigate identity never remounts the maket (and replays its intro)
  const nav = useNavigate();
  const navigate = useRef(nav);
  navigate.current = nav;
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    try {
      return mountMaket(el, {
        label: "Kandidat taman baru",
        action: "Buka di peta",
        font: "Inter, system-ui, sans-serif",
        onPick: () => navigate.current("/peta"),
      });
    } catch (err) {
      // The maket is illustration: a failure must never take the page down.
      if (import.meta.env.DEV) console.warn(err);
      return undefined;
    }
  }, []);

  return (
    <div className="mx-auto mb-10 h-[clamp(320px,80vw,640px)] w-full max-w-[760px] lg:mb-0 lg:h-[min(calc(100svh-var(--navbar-h)-80px),820px)] lg:min-h-[520px] lg:max-w-none">
      <canvas
        ref={canvas}
        role="img"
        aria-label="Maket isometrik Kota Batu: lereng berhutan di belakang, kebun, rumah, jalan, dan kolam di lembah, dengan satu petak hijau terang sebagai kandidat taman baru."
        className="block size-full touch-pan-y"
      />
    </div>
  );
}
