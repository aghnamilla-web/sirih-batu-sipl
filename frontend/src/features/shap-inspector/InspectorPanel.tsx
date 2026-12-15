import { useState, type ReactNode } from "react";
import { Button, KelasBadge, Skeleton, toast } from "@/components";
import { LAYER_BY_ID, LAYERS } from "@/config/layers";
import { useMap } from "@/features/map-explorer/MapContext";
import { formatCoord, formatNumber, formatShap } from "@/lib/format";
import { buildNarrative } from "@/lib/narrative";
import { cx } from "@/lib/cx";
import { MAX_PINS, useMapStore } from "@/stores/useMapStore";
import { downloadCsv } from "./exportCsv";
import { downloadWaterfallPng } from "./exportPng";
import { focusMapCanvas } from "./InspectController";
import { withUnit } from "./physical";
import type { InspectResponse } from "./types";
import { Waterfall } from "./Waterfall";

/** PRD copy, verbatim (G-8) */
export const COPY = {
  valueOnlyHint: "Aktifkan layer Hasil Pemodelan untuk melihat faktor penjelas SHAP",
  nodata: (reason: string) => `Tidak ada data model di titik ini. Penyebab: ${reason}.`,
  tepiWilayah: "Konteks tepi: sebagian jendela 450 m berada di luar wilayah studi. Interpretasi SHAP kurang andal.",
  tepiGrid: "Konteks tepi grid (reflect padding).",
  additivity: (gap: string) => `Σ SHAP + base berbeda ${gap} dari prediksi (aproksimasi GradientExplainer)`,
  taman: "Taman eksisting — bagian dari data latih; indeks tinggi sudah diharapkan.",
  error: "Layanan inspeksi tidak merespons.",
  perkiraan: "Nilai SHAP di titik ini adalah perkiraan; lihat Metodologi.",
};

export const ADDITIVITY_LIMIT = 0.05;
const MODEL_LAYERS = ["cnn-kelas", "cnn-indeks"];
const X_FITUR: Record<string, string> = { "x-elevasi": "Elevasi", "x-slope": "Slope", "x-ndvi": "NDVI", "x-pd": "PD", "x-rd": "RD" };

/** IN mode rule (PRD 4.3.4): SHAP when a model layer is on, values only otherwise */
export function useShapMode(): boolean {
  return useMapStore((s) => MODEL_LAYERS.some((id) => s.layers[id]?.visible));
}

/* ---------------------------------------------------------------- small parts */

const Icon = ({ d, className }: { d: string; className?: string }) => (
  <svg aria-hidden="true" viewBox="0 0 20 20" className={cx("size-4", className)} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const I = {
  close: "M5 5l10 10M15 5 5 15",
  compare: "M3.5 4.5h5v11h-5zM11.5 4.5h5v11h-5z",
  copy: "M7 7h9v9H7zM4 13V4h9",
  pin: "M10 17.5v-5M6.5 3.5h7l-1 5 2.5 2.5v1.5h-10V11L7.5 8.5z",
  csv: "M5 2.5h7l3 3v12H5zM8 10.5h4M8 13.5h4",
  png: "M3.5 4.5h13v11h-13zM3.5 12.5l4-4 3 3 2-2 3.5 3.5",
  info: "M10 17.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM10 9v4.5M10 6.5v.01",
};

function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "park" }) {
  return (
    <p className={cx("m-0 flex gap-2 rounded-md border px-3 py-2 text-[length:var(--text-xs)] leading-relaxed", tone === "park" ? "border-primary bg-primary-tint text-ink" : "border-hairline bg-sunken text-ink-muted")}>
      <Icon d={tone === "park" ? I.pin : I.info} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cx("border-t border-hairline px-4 py-4", className)}>
      <h3 className="m-0 mb-3 font-body text-[length:var(--text-xs)] font-semibold text-ink-muted">{title}</h3>
      {children}
    </section>
  );
}

/** index 0–1 on the class ramp, with the class breaks */
function IndexRamp({ value }: { value: number }) {
  return (
    <div className="relative mt-3 h-2 rounded-full" aria-hidden="true" style={{ background: "linear-gradient(90deg, var(--ramp-indeks-0), var(--ramp-indeks-1), var(--ramp-indeks-2), var(--ramp-indeks-3), var(--ramp-indeks-4))" }}>
      {[25, 50, 75].map((p) => (
        <span key={p} className="absolute top-0 h-2 w-px bg-card opacity-70" style={{ left: `${p}%` }} />
      ))}
      <span className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--marker-ring)] bg-[var(--marker-fill)] shadow-float" style={{ left: `${Math.min(100, Math.max(0, value * 100))}%` }} />
    </div>
  );
}

function PanelSkeleton() {
  return (
    <div className="space-y-4 px-4 py-4" aria-busy="true" aria-label="Memuat data titik">
      <Skeleton className="h-4 w-24" />
      <div className="flex items-center justify-between">
        <Skeleton className="h-9 w-28" />
        <Skeleton className="h-6 w-28" />
      </div>
      <Skeleton className="h-2 w-full" rounded="full" />
      <Skeleton className="h-64 w-full" rounded="lg" />
      <Skeleton className="h-12 w-full" />
    </div>
  );
}

/* ---------------------------------------------------------------- header */

export function PanelHeader({ title, onClose, children }: { title: string; onClose: () => void; children?: ReactNode }) {
  const pinned = useMapStore((s) => s.pinned);
  const panel = useMapStore((s) => s.rightPanel);
  const setPanel = useMapStore((s) => s.setRightPanel);
  const hasPoint = useMapStore((s) => !!s.inspectPoint);
  const compare = panel === "compare";
  const btn = "inline-flex size-8 items-center justify-center rounded-md text-ink-muted transition-colors duration-micro ease-out hover:bg-sunken hover:text-ink active:bg-hairline disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

  return (
    <header className="sticky top-0 z-10 border-b border-hairline bg-card px-4 pb-3 pt-3">
      <div className="flex items-center gap-1">
        <h2 className="m-0 flex-1 font-heading text-[length:var(--text-lg)] font-bold text-ink">{title}</h2>
        <button
          type="button"
          className={cx(btn, compare && "bg-sunken text-ink")}
          aria-pressed={compare}
          aria-label={compare ? "Kembali ke inspeksi titik" : `Bandingkan titik yang di-pin (${pinned.length})`}
          title={compare ? "Kembali ke inspeksi titik" : "Bandingkan titik yang di-pin"}
          disabled={!compare && pinned.length === 0}
          onClick={() => setPanel(compare ? (hasPoint ? "inspect" : "closed") : "compare")}
        >
          <Icon d={I.compare} />
        </button>
        <button type="button" className={btn} aria-label="Tutup panel" title="Tutup (Esc)" onClick={onClose}>
          <Icon d={I.close} />
        </button>
      </div>
      {children}
    </header>
  );
}

/* ---------------------------------------------------------------- body states */

function ValueOnly({ data }: { data?: InspectResponse }) {
  const layers = useMapStore((s) => s.layers);
  const active = LAYERS.filter((l) => layers[l.id]?.visible && l.group !== "admin" && !MODEL_LAYERS.includes(l.id));
  const value = (id: string): string => {
    if (!data) return "—";
    if (id === "y-taman") return data.model ? (data.model.taman_eksisting ? "Taman eksisting" : "Bukan taman eksisting") : "—";
    if (id === "x-landcover") return data.tutupan_lahan_titik?.label ?? "—";
    const k = data.shap?.kontribusi.find((c) => c.fitur === X_FITUR[id]);
    return k ? withUnit(k.nilai_titik, k.satuan) : "—";
  };
  return (
    <Section title="Nilai lapisan aktif">
      {active.length ? (
        <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-[length:var(--text-sm)]">
          {active.map((l) => (
            <div key={l.id} className="contents">
              <dt className="text-ink-muted">{LAYER_BY_ID[l.id].title}</dt>
              <dd className="num m-0 text-right text-ink">{value(l.id)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <p className="m-0 mt-3 text-[length:var(--text-sm)] text-ink-muted">{COPY.valueOnlyHint}</p>
    </Section>
  );
}

function ShapBody({ data }: { data: InspectResponse }) {
  const m = data.model!;
  const s = data.shap;
  const narrative = s ? buildNarrative(s.kontribusi) : [];
  return (
    <>
      <Section title="Indeks kesesuaian">
        <div className="flex items-end justify-between gap-3">
          <span className="num text-[32px] leading-none text-ink" data-testid="indeks">{formatNumber(m.indeks, 3)}</span>
          <KelasBadge kelas={m.kelas} />
        </div>
        <IndexRamp value={m.indeks} />
        {s ? (
          <dl className="m-0 mt-3 flex gap-6 text-[length:var(--text-2xs)]">
            <div className="flex gap-1.5">
              <dt className="text-ink-muted">base value</dt>
              <dd className="num m-0 text-ink">{formatNumber(s.base_value, 3)}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="text-ink-muted">Σ SHAP</dt>
              <dd className="num m-0 text-ink">{formatShap(s.sum_shap)}</dd>
            </div>
          </dl>
        ) : null}
        {m.taman_eksisting ? (
          <div className="mt-3">
            <Note tone="park">{COPY.taman}</Note>
          </div>
        ) : null}
      </Section>

      {s ? (
        <Section title="Faktor penjelas (SHAP)">
          <div className="rounded-lg border border-hairline bg-card p-3">
            <div className="mb-2 flex gap-4 text-[length:var(--text-2xs)] text-ink-muted" aria-hidden="true">
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[var(--shap-positive)]" />menaikkan</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[var(--shap-negative)]" />menurunkan</span>
            </div>
            <Waterfall shap={s} />
          </div>
        </Section>
      ) : null}

      {narrative.length ? (
        <Section title="Narasi otomatis">
          <p className="m-0 text-[length:var(--text-sm)] leading-[1.6] text-ink" data-testid="narasi">{narrative.join(" ")}</p>
        </Section>
      ) : null}

      <Notes data={data} />
    </>
  );
}

function Notes({ data }: { data: InspectResponse }) {
  const gap = data.shap?.additivity_gap ?? 0;
  const items = [
    data.flags.tepi_wilayah && COPY.tepiWilayah,
    data.flags.tepi_grid && COPY.tepiGrid,
    gap > ADDITIVITY_LIMIT && COPY.additivity(formatNumber(gap, 3)),
    data.flags.shap_perkiraan && COPY.perkiraan,
  ].filter(Boolean) as string[];
  if (!items.length) return null;
  return (
    <section className="space-y-2 border-t border-hairline px-4 py-4">
      {items.map((t) => (
        <Note key={t}>{t}</Note>
      ))}
    </section>
  );
}

/* ---------------------------------------------------------------- actions */

function Actions({ data }: { data: InspectResponse }) {
  const pinned = useMapStore((s) => s.pinned);
  const pin = useMapStore((s) => s.pin);
  const [busy, setBusy] = useState(false);
  const { lat, lon } = data.koordinat;
  const mine = pinned.find((p) => p.lat === lat && p.lng === lon);
  const full = !mine && pinned.length >= MAX_PINS;

  const csvPoints = () => (pinned.length ? pinned.map((p) => ({ no: p.id, data: p.data })) : [{ no: 1, data }]);

  return (
    <footer className="sticky bottom-0 mt-auto flex flex-wrap gap-1.5 border-t border-hairline bg-card px-4 py-3">
      <Button
        variant="secondary"
        size="sm"
        icon={<Icon d={I.pin} />}
        disabled={!!mine || full || data.status !== "OK"}
        onClick={() => pin(data)}
        title={full ? "Maksimal 3 titik" : undefined}
      >
        {mine ? `Di-pin sebagai ${mine.id}` : full ? "Maksimal 3 titik" : "Pin untuk dibandingkan"}
      </Button>
      <Button variant="quiet" size="sm" className="px-2.5" icon={<Icon d={I.csv} />} onClick={() => downloadCsv(csvPoints())} title={pinned.length ? "Semua titik yang di-pin" : "Titik ini"}>
        CSV
      </Button>
      <Button
        variant="quiet"
        size="sm"
        className="px-2.5"
        icon={<Icon d={I.png} />}
        disabled={!data.shap}
        loading={busy}
        loadingLabel="PNG"
        onClick={async () => {
          setBusy(true);
          try {
            await downloadWaterfallPng(data);
          } catch {
            toast({ title: "PNG gagal dibuat.", tone: "danger", duration: 4000 });
          } finally {
            setBusy(false);
          }
        }}
      >
        PNG
      </Button>
    </footer>
  );
}

/* ---------------------------------------------------------------- panel */

export function PlaceLine({ data, point }: { data?: InspectResponse; point: { lat: number; lng: number } }) {
  const lat = data?.koordinat.lat ?? point.lat;
  const lon = data?.koordinat.lon ?? point.lng;
  const coord = formatCoord(lat, lon, 5);
  return (
    <div className="mt-1.5 space-y-1">
      <p className="m-0 flex flex-wrap gap-x-3 text-[length:var(--text-sm)] font-medium text-ink">
        {data?.admin.desa ? <span>Desa {data.admin.desa}</span> : data ? <span className="text-ink-muted">Di luar poligon desa</span> : <Skeleton className="h-4 w-32" />}
        {data?.admin.kecamatan ? <span className="text-ink-muted">Kec. {data.admin.kecamatan}</span> : null}
      </p>
      <p className="num m-0 flex flex-wrap items-center gap-x-3 text-[length:var(--text-2xs)] text-ink-muted">
        <span data-testid="koordinat">{coord}</span>
        {data?.koordinat.row != null ? <span>r {data.koordinat.row} c {data.koordinat.col}</span> : null}
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-sm px-1 py-0.5 font-body text-[length:var(--text-2xs)] font-medium text-secondary transition-colors duration-micro ease-out hover:bg-sunken hover:text-ink active:bg-hairline"
          onClick={() => {
            void navigator.clipboard?.writeText(coord).then(
              () => toast({ title: "Koordinat disalin", tone: "success", duration: 2000 }),
              () => toast({ title: "Koordinat tidak dapat disalin", tone: "warning", duration: 3000 }),
            );
          }}
        >
          <Icon d={I.copy} className="size-3.5" />
          salin
        </button>
      </p>
    </div>
  );
}

export interface InspectorPanelProps {
  point: { lat: number; lng: number };
  data?: InspectResponse;
  error: unknown;
  pending: boolean;
  onRetry: () => void;
}

/** The right panel in inspect mode (PRD 4.3.4). */
export function InspectorPanel({ point, data, error, pending, onRetry }: InspectorPanelProps) {
  const map = useMap();
  const closeInspect = useMapStore((s) => s.closeInspect);
  const shapMode = useShapMode();
  const close = () => {
    closeInspect();
    focusMapCanvas(map);
  };

  let body: ReactNode;
  if (pending) body = <PanelSkeleton />;
  else if (error) {
    body = (
      <div className="px-4 py-6" role="alert">
        <p className="m-0 text-[length:var(--text-sm)] text-ink">
          {COPY.error}{" "}
          <button type="button" className="font-semibold text-primary underline underline-offset-2 hover:text-primary-hover" onClick={onRetry}>
            Coba lagi
          </button>
        </p>
      </div>
    );
  } else if (!data) body = <PanelSkeleton />;
  else if (!shapMode) body = <ValueOnly data={data} />;
  else if (data.status === "NODATA" || !data.model) {
    body = (
      <div className="px-4 py-6">
        <p className="m-0 rounded-md border border-dashed border-[var(--hairline-edge)] px-4 py-5 text-[length:var(--text-sm)] text-ink-muted" data-testid="nodata">
          {COPY.nodata(data.reason ?? "tidak diketahui")}
        </p>
      </div>
    );
  } else body = <ShapBody data={data} />;

  return (
    <>
      <PanelHeader title="Inspeksi Piksel" onClose={close}>
        <PlaceLine data={pending ? undefined : data} point={point} />
      </PanelHeader>
      <div aria-live="polite" aria-busy={pending}>{body}</div>
      {!pending && data && data.status === "OK" ? <Actions data={data} /> : null}
    </>
  );
}
