// Phase 8 acceptance tests (rule G-10): one block per MD criterion. Fixtures tests/fixtures/{model,layers,stats_kota}.json
// are real API responses saved from the running backend, so no number here is typed by hand (rule G-5).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import ModelInfoPage, { METODOLOGI, SECTIONS } from "@/features/model-info/ModelInfoPage";
import { architectureBlocks, flowNodes, variableMapHref, variableRows, type ModelInfoCard } from "@/features/model-info/data";
import { parseUrlState } from "@/features/map-explorer/urlState";
import { LAYERS } from "@/config/layers";
import { formatInt, formatNumber } from "@/lib/format";
import { initialMapState, useMapStore } from "@/stores/useMapStore";

const FRONTEND = process.cwd().endsWith("frontend") ? process.cwd() : resolve("WebGIS 1.0/frontend");
const fixture = (name: string) => JSON.parse(readFileSync(resolve(FRONTEND, `tests/fixtures/${name}.json`), "utf8"));
const MODEL: ModelInfoCard = fixture("model");
const LAYERS_JSON = fixture("layers");
const KOTA = fixture("stats_kota");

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

/** /model, /layers and /stats from the given bodies */
function stubApi(bodies: { model?: unknown; layers?: unknown; kota?: unknown } = {}) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((u: string) => {
      const url = new URL(u);
      calls.push(url.pathname + url.search);
      const body = url.pathname.endsWith("/model") ? (bodies.model ?? MODEL) : url.pathname.endsWith("/layers") ? (bodies.layers ?? LAYERS_JSON) : (bodies.kota ?? KOTA);
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    }),
  );
  return calls;
}

const here = { path: "" };
function Where() {
  const l = useLocation();
  here.path = l.pathname + l.search;
  return null;
}

async function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/metodologi"]}>
        <Where />
        <Routes>
          <Route path="/metodologi" element={<ModelInfoPage />} />
          <Route path="/peta" element={<p data-testid="peta">peta</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return screen.findByTestId("model-info");
}

/** IntersectionObserver for jsdom: records the instances so a test can fire them */
class FakeIO {
  static all: FakeIO[] = [];
  observed: Element[] = [];
  constructor(public cb: IntersectionObserverCallback, public opts?: IntersectionObserverInit) {
    FakeIO.all.push(this);
  }
  observe(el: Element) { this.observed.push(el); }
  unobserve() {}
  disconnect() { this.observed = []; }
  takeRecords() { return []; }
  fire() { this.cb([], this as unknown as IntersectionObserver); }
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  useMapStore.setState(initialMapState());
  FakeIO.all = [];
});
afterEach(() => {
  // the MD-06 test gives the page a height; the own property goes, jsdom's getter comes back
  Reflect.deleteProperty(document.documentElement, "scrollHeight");
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/* ------------------------------------------------------------------ MD-01 */

describe("MD-01 paragraf metodologi verbatim", () => {
  it("the paragraph is the PRD 4.5 quote, character for character, and the page shows exactly it", async () => {
    // the PRD sits next to the repository; read the quote from it, not from a copy
    const prd = readFileSync(resolve(FRONTEND, "../../PRD_SIRIH-BATU.md"), "utf8");
    const quote = prd.match(/^\s*>\s*"(Model ini mengevaluasi[^"]+)"\s*$/m)?.[1];
    expect(quote).toBeTruthy();
    expect(METODOLOGI).toBe(quote);

    stubApi();
    await renderPage();
    expect(screen.getByTestId("metodologi").textContent).toBe(quote);
  });
});

/* ------------------------------------------------------------------ MD-02 */

describe("MD-02 semua angka dibaca dari /api/v1/model", () => {
  it("the page reads /model and shows the card's figures", async () => {
    const calls = stubApi();
    await renderPage();
    expect(calls.some((c) => c.endsWith("/api/v1/model"))).toBe(true);
    const page = screen.getByTestId("model-info");
    const t = MODEL.metrics.test;
    expect(page.querySelector('[data-metric="auc"]')?.textContent).toBe(formatNumber(t.auc, 4));
    expect(screen.getByTestId("params-total").textContent).toBe(formatInt(MODEL.params.total));
    expect(screen.getByTestId("flow-diagram").textContent).toContain(`Taman ${formatInt(MODEL.samples.taman)} : BG ${formatInt(MODEL.samples.background)}`);
  });

  it("a different card changes every figure: AUC, accuracy, CV, samples, parameters, blocks", async () => {
    const card: ModelInfoCard = structuredClone(MODEL);
    card.metrics.test.auc = 0.7771;
    card.metrics.test.accuracy = 0.6662;
    card.metrics.test.taman.precision = 0.5123;
    card.metrics.test.taman.recall = 0.6349;
    card.metrics.spatial_cv.auc_mean = 0.6543;
    card.metrics.spatial_cv.auc_std = 0.0432;
    card.metrics.spatial_cv.block_auc = { "0": 0.61, "2": 0.66, "3": 0.93 };
    card.metrics.spatial_cv.n_blocks_valid = 3;
    card.samples = { ...card.samples, taman: 111, background: 333 };
    card.params = { total: 99999, trainable: 99000, non_trainable: 999 };
    card.hyperparameters = { ...card.hyperparameters, stride: 3, batch_size: 32, epochs: 55, cv_blocks: [3, 3] };
    stubApi({ model: card });
    await renderPage();
    const text = screen.getByTestId("model-info").textContent ?? "";

    for (const s of ["0,7771", "0,6662", "0,654 ± 0,043", "Taman 111 : BG 333", "99.999", "stride 3", "3×3", "0,512", "0,635", "63 %"]) expect(text).toContain(s);
    // nothing of the real card survives: the old figures came from the API, not from the code
    for (const s of ["0,9213", "0,921", "0,8280", "0,828 ± 0,081", "Taman 261", "104.481", "0,607", "0,872"]) expect(text).not.toContain(s);
    expect(screen.getAllByTestId("auc-bar")).toHaveLength(3);
  });

  it("the architecture blocks and their parameters are summed from the card's Keras summary", () => {
    const blocks = architectureBlocks(MODEL.architecture, MODEL.hyperparameters.dropout);
    expect(blocks.map((b) => b.blok)).toEqual(["Input", "Konv 1", "Konv 2", "Konv 3", "Head"]);
    expect(blocks.reduce((a, b) => a + b.params, 0)).toBe(MODEL.params.total);
    expect(blocks.reduce((a, b) => a + b.params, 0)).toBe(MODEL.architecture.reduce((a, l) => a + l.params, 0));
  });
});

/* ------------------------------------------------------------------ MD-03 */

describe("MD-03 tabel variabel 6 X + 1 Y dari manifest", () => {
  it("lists six X and one Y with the manifest unit, range and source", async () => {
    stubApi();
    await renderPage();
    const rows = within(screen.getByTestId("variable-table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(7);
    expect(rows.filter((r) => r.dataset.peran === "X")).toHaveLength(6);
    expect(rows.filter((r) => r.dataset.peran === "Y")).toHaveLength(1);

    for (const r of rows) {
      const entry = LAYERS_JSON.layers.find((l: { id: string }) => l.id === r.dataset.variable);
      expect(entry).toBeTruthy();
      expect(within(r).getByTestId("satuan").textContent).toBe(entry.unit);
      expect(r.textContent).toContain(entry.source);
      if (typeof entry.stats.min === "number") {
        const rentang = within(r).getByTestId("rentang").textContent ?? "";
        const [lo, hi] = rentang.split(" – ");
        expect(lo).toMatch(new RegExp(`^${formatNumber(entry.stats.min, 0).split(",")[0].replace("−", "−?")}`));
        expect(hi).toBeTruthy();
      }
    }
  });

  it("a different manifest range shows up in the table", () => {
    const layers = structuredClone(LAYERS_JSON);
    const slope = layers.layers.find((l: { id: string }) => l.id === "x-slope");
    slope.stats.min = 2;
    slope.stats.max = 61.25;
    const row = variableRows(MODEL, layers, KOTA.data).find((r) => r.layerId === "x-slope");
    expect(row?.rentang).toBe(`${formatNumber(2, 1)} – ${formatNumber(61.25, 1)}`);
    expect(row?.satuan).toBe(slope.unit);
  });

  it("the land cover row carries the direction of each of its model channels", () => {
    const lc = variableRows(MODEL, LAYERS_JSON, KOTA.data).find((r) => r.layerId === "x-landcover");
    const binary = MODEL.features.filter((f) => f.type === "biner");
    expect(lc?.arah).toHaveLength(binary.length);
    const bare = binary.find((f) => f.code === "LC_Bare_Ground");
    expect(lc?.arah.find((a) => bare?.label.endsWith(a.label))?.arah).toBe(KOTA.data.shap_arah.fitur.LC_Bare_Ground.arah);
  });
});

/* ------------------------------------------------------------------ MD-04 */

describe("MD-04 diagram alur SVG statis yang dapat diakses", () => {
  it("is an inline SVG with a <title>, a <desc>, and both named by aria-labelledby", async () => {
    stubApi();
    await renderPage();
    const svg = screen.getByTestId("flow-diagram");
    expect(svg.tagName.toLowerCase()).toBe("svg");
    expect(svg.getAttribute("role")).toBe("img");
    const title = svg.querySelector(":scope > title");
    const desc = svg.querySelector(":scope > desc");
    expect(title?.textContent).toBeTruthy();
    expect(desc?.textContent?.length).toBeGreaterThan(100);
    expect(svg.getAttribute("aria-labelledby")?.split(" ")).toEqual([title?.id, desc?.id]);
    // static: no script, no animation
    expect(svg.querySelector("script, animate, animateTransform")).toBeNull();
    // the accessible name reads like the picture: every node is in the description
    const nodes = flowNodes(MODEL);
    expect(svg.querySelectorAll("[data-node]")).toHaveLength(Object.keys(nodes).length);
    expect(desc?.textContent).toContain(`AUC ${formatNumber(MODEL.metrics.test.auc, 3)}`);
  });

  it("the text description is in the DOM and becomes visible on request", async () => {
    stubApi();
    await renderPage();
    const list = screen.getByTestId("flow-text");
    expect(list.querySelectorAll("li").length).toBeGreaterThanOrEqual(10);
    expect(list.className).toContain("sr-only");
    fireEvent.click(screen.getByRole("button", { name: "Lihat sebagai teks" }));
    expect(screen.getByTestId("flow-text").className).not.toContain("sr-only");
  });
});

/* ------------------------------------------------------------------ MD-05 */

describe("MD-05 tombol Lihat di peta", () => {
  it("every variable has one, and its link opens /peta with only that raster on", async () => {
    stubApi();
    await renderPage();
    const links = screen.getAllByTestId("lihat-di-peta");
    expect(links).toHaveLength(7);
    const rasters = LAYERS.filter((l) => l.source.type === "raster").map((l) => l.id);
    for (const a of links) {
      const id = a.closest("tr")?.dataset.variable as string;
      const href = a.getAttribute("href") ?? "";
      expect(href.startsWith("/peta?")).toBe(true);
      const state = parseUrlState(href.slice(href.indexOf("?")));
      for (const r of rasters) expect(state.layers?.[r]?.visible).toBe(r === id);
    }
    expect(variableMapHref("x-ndvi")).toContain("x-ndvi:");
  });

  it("a click sets the map store and opens the map", async () => {
    stubApi();
    await renderPage();
    useMapStore.getState().setVisible("cnn-kelas", true);
    const row = screen.getAllByTestId("lihat-di-peta").find((a) => a.closest("tr")?.dataset.variable === "x-rd") as HTMLElement;
    fireEvent.click(row);
    await screen.findByTestId("peta");
    expect(here.path.startsWith("/peta?layers=")).toBe(true);
    const layers = useMapStore.getState().layers;
    expect(layers["x-rd"].visible).toBe(true);
    expect(layers["cnn-kelas"].visible).toBe(false);
  });
});

/* ------------------------------------------------------------------ MD-06 */

describe("MD-06 daftar isi sticky menyorot bagian aktif", () => {
  it("lists the ten sections in a sticky column", async () => {
    stubApi();
    await renderPage();
    const toc = screen.getByTestId("toc");
    expect(within(toc).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(SECTIONS.map((s) => `#${s.id}`));
    expect(SECTIONS).toHaveLength(10);
    for (const s of SECTIONS) expect(document.getElementById(s.id)).not.toBeNull();
    expect(toc.parentElement?.className).toContain("sticky");
  });

  it("an IntersectionObserver watches every section and the section being read is marked", async () => {
    vi.stubGlobal("IntersectionObserver", FakeIO);
    // jsdom lays nothing out: give the page a height so the reader is not "at the bottom"
    Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 100_000 });
    stubApi();
    await renderPage();
    const io = FakeIO.all.find((o) => o.observed.length === SECTIONS.length);
    expect(io).toBeTruthy();
    expect(io?.observed.map((e) => e.id)).toEqual(SECTIONS.map((s) => s.id));

    // put the reading line inside "variabel": every section above it has its top above the line
    const at = (id: string) => {
      const idx = SECTIONS.findIndex((s) => s.id === id);
      SECTIONS.forEach((s, i) => {
        const el = document.getElementById(s.id) as HTMLElement;
        el.getBoundingClientRect = () => ({ top: (i - idx) * 500 + 10 }) as DOMRect;
      });
      act(() => io?.fire());
    };
    const current = () => within(screen.getByTestId("toc")).getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "location");

    at("variabel");
    expect(current().map((a) => a.textContent)).toEqual(["Variabel"]);
    at("akurasi");
    await waitFor(() => expect(current().map((a) => a.textContent)).toEqual(["Akurasi"]));
  });
});
