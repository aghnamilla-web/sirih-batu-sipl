// Phase 6 acceptance tests (rule G-10): one block per IN and EC criterion that can be checked without WebGL.
// Fixtures in tests/fixtures/inspect_*.json are real /api/v1/inspect responses saved from the running backend.
// IN-02, IN-03, EC-02, EC-06 are server-side and live in backend/tests (test_inspect.py, test_latency.py).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";
import { initialMapState, MAX_PINS, useMapStore } from "@/stores/useMapStore";
import type { InspectResponse } from "@/features/shap-inspector/types";
import { InspectorPanel, COPY, ADDITIVITY_LIMIT } from "@/features/shap-inspector/InspectorPanel";
import { ComparePanel } from "@/features/shap-inspector/ComparePanel";
import { Waterfall } from "@/features/shap-inspector/Waterfall";
import { WF, orderedContributions, waterfallModel } from "@/features/shap-inspector/waterfallModel";
import { physicalLine } from "@/features/shap-inspector/physical";
import { CSV_BOM, buildCsv } from "@/features/shap-inspector/exportCsv";
import { INSPECT_DEBOUNCE_MS, fetchInspect, useInspect } from "@/features/shap-inspector/useInspect";
import { OUTSIDE_MESSAGE, insideKota } from "@/features/shap-inspector/InspectController";
import { inspectMarkerEl, pinMarkerEl, setMarkerNoData } from "@/features/shap-inspector/markers";
import { buildNarrative, narrativePicks } from "@/lib/narrative";
import { formatShap } from "@/lib/format";
import { MapInfoBar } from "@/features/map-explorer/MapInfoBar";
import { TILE_FAILED } from "@/features/map-explorer/LayerSidebar";
import { desaNotFound } from "@/features/map-explorer/VillageSearch";
import { NO_WEBGL, webglSupported } from "@/features/map-explorer/webgl";
import { useCursorStore } from "@/stores/useMapStore";

// maplibre-gl (pulled in by the marker code) builds its worker blob at import time; jsdom has no createObjectURL
vi.hoisted(() => {
  if (!URL.createObjectURL) URL.createObjectURL = () => "blob:stub";
});

const FRONTEND = process.cwd().endsWith("frontend") ? process.cwd() : resolve("WebGIS 1.0/frontend");
const fixture = (name: string): InspectResponse => JSON.parse(readFileSync(resolve(FRONTEND, `tests/fixtures/inspect_${name}.json`), "utf8"));
const SISIR = fixture("sisir");
const TAMAN = fixture("taman");
const TEPI = fixture("tepi");
const NODATA = fixture("nodata");
const TOKENS = readFileSync(resolve(FRONTEND, "src/styles/design-tokens.css"), "utf8");
const GLOBALS = readFileSync(resolve(FRONTEND, "src/styles/globals.css"), "utf8");
const token = (name: string) => TOKENS.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim().split(/\s/)[0];

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

function Wrap({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

const panel = (data: InspectResponse | undefined, extra: Partial<Parameters<typeof InspectorPanel>[0]> = {}) =>
  render(
    <Wrap>
      <InspectorPanel point={{ lat: -7.87323, lng: 112.52845 }} data={data} error={null} pending={false} onRetry={() => {}} {...extra} />
    </Wrap>,
  );

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  useMapStore.setState({ ...initialMapState(), pinned: [] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------- IN

describe("IN-01: the marker is 10 px #0F172A with a 2 px white ring; the panel opens on click", () => {
  it("marker tokens and class", () => {
    expect(token("--marker-fill")).toBe("#0F172A");
    expect(token("--marker-ring")).toBe("#FFFFFF");
    const css = GLOBALS.slice(GLOBALS.indexOf(".sb-marker {"));
    expect(css).toMatch(/width:\s*10px/);
    expect(css).toMatch(/border:\s*2px solid var\(--marker-ring\)/);
    expect(inspectMarkerEl().className).toContain("sb-marker");
  });
  it("inspectAt opens the panel at once, skeleton while pending", () => {
    useMapStore.getState().inspectAt({ lat: -7.87, lng: 112.52 });
    expect(useMapStore.getState().rightPanel).toBe("inspect");
    panel(undefined, { pending: true });
    expect(screen.getByRole("heading", { name: "Inspeksi Piksel" })).toBeTruthy();
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(screen.queryByTestId("waterfall")).toBeNull();
  });
});

describe("IN-04: waterfall of 10 features by |SHAP|, base to prediksi, token colours on the card", () => {
  it("model: 10 rows, |SHAP| descending, starts at base, ends at prediksi", () => {
    const m = waterfallModel(SISIR.shap!);
    expect(m.rows).toHaveLength(10);
    const abs = m.rows.map((r) => Math.abs(r.k.shap));
    expect(abs).toEqual([...abs].sort((a, b) => b - a));
    expect(m.rows[0].from).toBeCloseTo(SISIR.shap!.base_value, 9);
    expect(m.rows[9].to).toBeCloseTo(SISIR.shap!.base_value + SISIR.shap!.sum_shap, 4); // API rounds each SHAP to 1e-6
    expect(m.prediksi).toBeCloseTo(SISIR.shap!.prediksi, 9);
  });
  it("bars use --shap-positive #D73027 and --shap-negative #4575B4", () => {
    expect(token("--shap-positive")).toBe("#D73027");
    expect(token("--shap-negative")).toBe("#4575B4");
    render(<Waterfall shap={SISIR.shap!} />);
    const rows = [...document.querySelectorAll("[data-testid=waterfall] g[data-fitur]")];
    expect(rows).toHaveLength(10);
    for (const g of rows) {
      const shap = Number(g.getAttribute("data-shap"));
      const fill = g.querySelector("rect")!.getAttribute("fill");
      expect(fill).toBe(shap >= 0 ? "var(--shap-positive)" : "var(--shap-negative)");
    }
  });
  it("chart sits on a #FFFFFF card with a #E2E8F0 border", () => {
    expect(token("--color-surface-card")).toBe("#FFFFFF");
    expect(token("--color-border")).toBe("#E2E8F0");
    panel(SISIR);
    const card = screen.getByTestId("waterfall").closest("div.rounded-lg")!;
    expect(card.className).toContain("bg-card");
    expect(card.className).toContain("border-hairline");
  });
});

describe("IN-05: each bar carries its physical value with the unit", () => {
  const by = (d: InspectResponse, f: string) => d.shap!.kontribusi.find((k) => k.fitur === f)!;
  it("continuous: point value and 450 m window mean", () => {
    expect(physicalLine(by(SISIR, "Slope"))).toBe("5,0° (rerata 3,0°)");
    expect(physicalLine(by(TEPI, "RD"))).toBe("95 m (rerata 422 m)");
    expect(physicalLine(by(TEPI, "Elevasi"))).toBe("1.125 mdpl (rerata 1.217 mdpl)");
  });
  it("land-cover channels: share of the window", () => {
    expect(physicalLine(by(SISIR, "LC_Built_Area"))).toBe("100 % jendela");
    expect(physicalLine(by(TEPI, "LC_Tree"))).toBe("49 % jendela");
  });
  it("every row in the chart shows one", () => {
    render(<Waterfall shap={SISIR.shap!} />);
    for (const k of SISIR.shap!.kontribusi) expect(screen.getAllByText(physicalLine(k)).length).toBeGreaterThan(0);
  });
});

describe("IN-06: signed SHAP in JetBrains Mono tabular-nums, fixed width", () => {
  it("every value has a sign and the same character count", () => {
    const all = [SISIR, TAMAN, TEPI].flatMap((d) => d.shap!.kontribusi.map((k) => formatShap(k.shap)));
    for (const s of all) expect(s).toMatch(/^[+−±]\d,\d{3}$/);
    expect(new Set(all.map((s) => s.length)).size).toBe(1);
  });
  it("values are end-anchored at one x, in the mono face with tabular figures", () => {
    render(<Waterfall shap={SISIR.shap!} />);
    const vals = [...document.querySelectorAll("[data-testid=waterfall] g[data-fitur] text[text-anchor=end]")];
    expect(vals).toHaveLength(10);
    expect(new Set(vals.map((t) => t.getAttribute("x")))).toEqual(new Set([String(WF.width)]));
    for (const t of vals) {
      expect(t.getAttribute("font-family") ?? t.getAttribute("style") ?? t.getAttribute("class")).toMatch(/mono/);
    }
  });
});

describe("IN-07: a new click aborts the old request and never shows the old point's data", () => {
  it("fetchInspect passes the abort through", async () => {
    const seen: AbortSignal[] = [];
    vi.stubGlobal("fetch", vi.fn((_u: string, o: RequestInit) => {
      seen.push(o.signal!);
      return new Promise((_r, rej) => o.signal!.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError"))));
    }));
    const ac = new AbortController();
    const p = fetchInspect(-7.87, 112.52, ac.signal);
    ac.abort();
    await expect(p).rejects.toThrow();
    expect(seen[0].aborted).toBe(true);
  });
  it("useInspect cancels A when B arrives and only renders B", async () => {
    const log: { lat: string; signal: AbortSignal }[] = [];
    vi.stubGlobal("fetch", vi.fn((u: string, o: RequestInit) => {
      const lat = new URL(u, "http://x").searchParams.get("lat")!;
      log.push({ lat, signal: o.signal! });
      const body = Number(lat) === -7.8 ? { ...SISIR, koordinat: { ...SISIR.koordinat, lat: -7.8 } } : SISIR;
      return new Promise((res, rej) => {
        const t = setTimeout(() => res(new Response(JSON.stringify(body), { status: 200 })), 200);
        o.signal!.addEventListener("abort", () => { clearTimeout(t); rej(new DOMException("aborted", "AbortError")); });
      });
    }));
    const wrapper = ({ children }: { children: ReactNode }) => <Wrap>{children}</Wrap>;
    const { result, rerender } = renderHook(({ p }) => useInspect(p), { wrapper, initialProps: { p: { lat: -7.9, lng: 112.5, seq: 1 } } });
    await waitFor(() => expect(log).toHaveLength(1), { timeout: 1000 });
    rerender({ p: { lat: -7.8, lng: 112.5, seq: 2 } });
    expect(result.current.data).toBeUndefined(); // never A's answer under B's marker
    await waitFor(() => expect(result.current.data?.koordinat.lat).toBe(-7.8), { timeout: 2000 });
    expect(log[0].signal.aborted).toBe(true);
    expect(log).toHaveLength(2);
  });
});

describe("IN-08 / EC-12: note when additivity_gap > 0,05", () => {
  it("shown for a gap of 0,099, hidden for 0,003", () => {
    expect(TEPI.shap!.additivity_gap).toBeGreaterThan(ADDITIVITY_LIMIT);
    panel(TEPI);
    expect(screen.getByText(COPY.additivity("0,099"))).toBeTruthy();
    cleanup();
    panel(SISIR);
    expect(screen.queryByText(/Σ SHAP \+ base berbeda/)).toBeNull();
  });
});

describe("IN-09 / EC-11: existing-park badge", () => {
  it("taman_eksisting = true shows SHAP plus the badge", () => {
    expect(TAMAN.model!.taman_eksisting).toBe(true);
    panel(TAMAN);
    expect(screen.getByText(COPY.taman)).toBeTruthy();
    expect(COPY.taman.startsWith("Taman eksisting — bagian dari data latih")).toBe(true);
    expect(screen.getByTestId("waterfall")).toBeTruthy();
  });
  it("absent on other pixels", () => {
    panel(SISIR);
    expect(screen.queryByText(COPY.taman)).toBeNull();
  });
});

describe("IN-10: ✕ closes the panel and clears the marker", () => {
  it("the close button runs closeInspect", () => {
    useMapStore.getState().inspectAt({ lat: -7.87, lng: 112.52 });
    panel(SISIR);
    fireEvent.click(screen.getByRole("button", { name: "Tutup panel" }));
    expect(useMapStore.getState().inspectPoint).toBeNull();
    expect(useMapStore.getState().rightPanel).toBe("closed");
  });
});

describe("IN-11: pin up to 3 points, numbered 1–3; compare table per point", () => {
  it("store refuses a fourth and reuses the first free number", () => {
    const at = (lat: number) => ({ ...SISIR, koordinat: { ...SISIR.koordinat, lat } });
    const s = useMapStore.getState();
    expect([s.pin(at(1)), s.pin(at(2)), s.pin(at(3)), s.pin(at(4))]).toEqual([true, true, true, false]);
    expect(MAX_PINS).toBe(3);
    expect(useMapStore.getState().pinned.map((p) => p.id)).toEqual([1, 2, 3]);
    useMapStore.getState().unpin(2);
    useMapStore.getState().pin(at(5));
    expect(useMapStore.getState().pinned.map((p) => p.id)).toEqual([1, 2, 3]);
    expect(pinMarkerEl(2).textContent).toBe("2");
  });
  it("same coordinate is not pinned twice", () => {
    useMapStore.getState().pin(SISIR);
    useMapStore.getState().pin(SISIR);
    expect(useMapStore.getState().pinned).toHaveLength(1);
  });
  it("compare table: a column per pin with indeks, kelas, 10 SHAP and physical values", () => {
    const s = useMapStore.getState();
    s.pin(SISIR);
    s.pin(TEPI);
    s.setRightPanel("compare");
    render(<Wrap><ComparePanel /></Wrap>);
    const table = screen.getByRole("table");
    const header = table.querySelector("[role=row]")!;
    expect(header.children).toHaveLength(3); // label + 2 pins
    const text = table.textContent!;
    expect(text).toContain("Indeks");
    expect(text).toContain("Kelas");
    for (const k of SISIR.shap!.kontribusi) {
      expect(text).toContain(k.label);
      expect(text).toContain(physicalLine(k));
    }
  });
});

describe("IN-12: CSV of every pinned point, UTF-8 BOM, ';' separator", () => {
  const csv = buildCsv([{ no: 1, data: SISIR }, { no: 2, data: TEPI }]);
  const lines = csv.slice(1).split("\r\n").filter(Boolean);
  const head = lines[0].split(";");
  it("BOM and separator", () => {
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(CSV_BOM).toBe("﻿");
    expect(lines).toHaveLength(3);
    for (const l of lines) expect(l.split(";")).toHaveLength(head.length);
  });
  it("coordinates, desa, kecamatan, indeks, kelas, 10 SHAP, 10 physical values", () => {
    for (const c of ["lat", "lon", "desa", "kecamatan", "indeks", "kelas"]) expect(head).toContain(c);
    expect(head.filter((h) => h.startsWith("shap_"))).toHaveLength(10);
    expect(head.filter((h) => h.startsWith("nilai_"))).toHaveLength(10);
    const row = lines[1].split(";");
    expect(row[head.indexOf("desa")]).toBe("Sisir");
    expect(row[head.indexOf("indeks")]).toBe("0,80492"); // decimal comma for the ID locale
  });
});

describe("IN-13: PNG export (2×) with the icon watermark and coordinates", () => {
  it("the renderer draws the light icon and the coordinate text at scale 2", () => {
    const src = readFileSync(resolve(FRONTEND, "src/features/shap-inspector/exportPng.ts"), "utf8");
    expect(src).toContain("icon-light.svg");
    expect(src).toMatch(/SCALE\s*=\s*2|scale\(2, 2\)|\* 2/);
    expect(src).toMatch(/koordinat|lat/);
  });
});

describe("IN-14: the right panel scrolls; 400 px on desktop; 60 % bottom sheet on tablet", () => {
  it("token and classes", () => {
    expect(token("--sidebar-right-w")).toBe("400px");
    const src = readFileSync(resolve(FRONTEND, "src/features/shap-inspector/ShapInspector.tsx"), "utf8");
    expect(src).toContain("overflow-y-auto");
    expect(src).toContain("lg:w-[var(--sidebar-right-w)]");
    expect(src).toContain("max-lg:h-[60dvh]");
  });
});

describe("Narasi otomatis: top two positive and the largest negative at |SHAP| ≥ 0,02", () => {
  it("Sisir: slope and built area", () => {
    const picks = narrativePicks(SISIR.shap!.kontribusi);
    expect(picks.up.map((k) => k.fitur)).toEqual(["Slope", "LC_Tree"]);
    expect(picks.down?.fitur).toBe("LC_Built_Area");
    const lines = buildNarrative(SISIR.shap!.kontribusi);
    expect(lines[0]).toMatch(/^Lereng landai .* menaikkan indeks \+0,361\.$/);
    expect(lines.at(-1)).toMatch(/menurunkan indeks −0,183\.$/);
  });
});

// ---------------------------------------------------------------- EC

describe("EC-01: a click outside Kota Batu calls nothing", () => {
  const boundary = JSON.parse(readFileSync(resolve(FRONTEND, "public/data/vector/kota_boundary.geojson"), "utf8"));
  it("inside / outside the city polygon", () => {
    expect(insideKota(boundary, 112.52845, -7.87323)).toBe(true);
    expect(insideKota(boundary, 112.43, -7.8)).toBe(false);
    expect(insideKota(undefined, 112.52845, -7.87323)).toBeNull();
  });
  it("PRD text", () => {
    expect(OUTSIDE_MESSAGE).toBe("Titik berada di luar wilayah kajian Kota Batu. Klik di dalam batas kota.");
  });
});

describe("EC-03: NODATA card with the reason; grey marker", () => {
  it("text and marker state", () => {
    panel(NODATA);
    expect(screen.getByTestId("nodata").textContent).toBe(`Tidak ada data model di titik ini. Penyebab: ${NODATA.reason}.`);
    expect(screen.queryByRole("button", { name: /Pin untuk/ })).toBeNull();
    const el = inspectMarkerEl();
    setMarkerNoData(el, true);
    expect(el.classList.contains("sb-marker--nodata")).toBe(true);
  });
});

describe("EC-04 / EC-05: edge notes", () => {
  it("tepi_wilayah and tepi_grid", () => {
    panel(TEPI);
    expect(screen.getByText(COPY.tepiWilayah)).toBeTruthy();
    cleanup();
    panel({ ...SISIR, flags: { ...SISIR.flags, tepi_grid: true } });
    expect(screen.getByText(COPY.tepiGrid)).toBeTruthy();
    expect(screen.queryByText(COPY.tepiWilayah)).toBeNull();
  });
});

describe("EC-07: rapid clicks are debounced to one request", () => {
  it(`${INSPECT_DEBOUNCE_MS} ms debounce`, async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn((u: string) => {
      calls.push(new URL(u, "http://x").searchParams.get("lat")!);
      return Promise.resolve(new Response(JSON.stringify(SISIR), { status: 200 }));
    }));
    const wrapper = ({ children }: { children: ReactNode }) => <Wrap>{children}</Wrap>;
    const { rerender } = renderHook(({ p }) => useInspect(p), { wrapper, initialProps: { p: { lat: -7.81, lng: 112.5, seq: 1 } } });
    for (let i = 2; i <= 4; i++) {
      await act(() => new Promise((r) => setTimeout(r, 40)));
      rerender({ p: { lat: -7.8 - i / 100, lng: 112.5, seq: i } });
    }
    await waitFor(() => expect(calls.length).toBeGreaterThan(0), { timeout: 1000 });
    await act(() => new Promise((r) => setTimeout(r, 300)));
    // the first click goes out at once; the clicks in between never reach the network, the last one does
    expect(calls.map(Number)).toEqual([-7.81, -7.84]);
  });
});

describe("EC-08: backend down shows the error and a retry", () => {
  it("text and retry", () => {
    const retry = vi.fn();
    panel(undefined, { error: new Error("x"), onRetry: retry });
    expect(screen.getByRole("alert").textContent).toBe("Layanan inspeksi tidak merespons. Coba lagi");
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe("EC-09: a failed tile layer keeps its row with a warning", () => {
  it("tooltip text and store flag", () => {
    expect(TILE_FAILED).toBe("Tile layer gagal dimuat");
    useMapStore.getState().setTileError("cnn-kelas", true);
    expect(useMapStore.getState().tileErrors["cnn-kelas"]).toBe(true);
  });
});

describe("EC-13: no WebGL, a message and a Dashboard link", () => {
  it("detection and text", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    expect(webglSupported()).toBe(false);
    expect(NO_WEBGL).toBe("Peramban Anda tidak mendukung WebGL.");
  });
});

describe("EC-14: past z 14 the info bar says 'Resolusi data 30 m'", () => {
  it("shown at 15, hidden at 13", () => {
    useCursorStore.setState({ zoom: 15.2, lngLat: null });
    render(<MapInfoBar />);
    expect(screen.getByTestId("overzoom").closest("div")!.textContent).toBe("Resolusi data30 m");
    cleanup();
    useCursorStore.setState({ zoom: 13 });
    render(<MapInfoBar />);
    expect(screen.queryByTestId("overzoom")).toBeNull();
  });
});

describe("EC-15: an unknown ?desa= gives a notice", () => {
  it("PRD text", () => {
    expect(desaNotFound("xyz")).toBe("Desa 'xyz' tidak ditemukan.");
  });
});
