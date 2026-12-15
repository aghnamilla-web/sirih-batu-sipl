// Phase 7 acceptance tests (rule G-10): one block per DB criterion. Fixtures in tests/fixtures/stats_*.json are
// real /api/v1/stats responses saved from the running backend, so no number here is typed by hand (rule G-5).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import DashboardPage from "@/features/dashboard/DashboardPage";
import { KELAS_IDS, kpiFor, selectScope, type DashboardData, type DesaItem, type KecamatanItem, type KotaData } from "@/features/dashboard/data";
import { histogramModel, kelasOfBin } from "@/features/dashboard/IndexHistogram";
import { DEFAULT_SORT, buildDesaCsv, desaHref, sortDesa } from "@/features/dashboard/DesaRankingTable";
import { CSV_BOM } from "@/features/shap-inspector/exportCsv";
import { initialMapState, useMapStore } from "@/stores/useMapStore";

const FRONTEND = process.cwd().endsWith("frontend") ? process.cwd() : resolve("WebGIS 1.0/frontend");
const raw = (name: string) => readFileSync(resolve(FRONTEND, `tests/fixtures/stats_${name}.json`), "utf8");
const json = (name: string) => JSON.parse(raw(name));
const TOKENS = readFileSync(resolve(FRONTEND, "src/styles/design-tokens.css"), "utf8");
const token = (name: string) => TOKENS.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim().split(/\s/)[0];

const KOTA = json("kota");
const KEC = json("kecamatan");
const DESA = json("desa");
const KEC_ONE: Record<string, { histogram: unknown }> = Object.fromEntries(["batu", "bumiaji", "junrejo"].map((k) => [k, json(`kecamatan_${k}`)]));

const DATA: DashboardData = {
  kota: KOTA.data as KotaData,
  kotaHistogram: KOTA.histogram,
  kecamatan: KEC.data.items as KecamatanItem[],
  kecamatanHistogram: Object.fromEntries(Object.entries(KEC_ONE).map(([k, v]) => [k, v.histogram as DashboardData["kotaHistogram"]])),
  desa: DESA.data.items as DesaItem[],
};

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

/** /stats from the fixtures, by query */
function stubStats() {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((u: string) => {
      const q = new URL(u).searchParams;
      calls.push(q.toString());
      const level = q.get("level");
      const id = q.get("id");
      const body = level === "kota" ? raw("kota") : level === "desa" ? raw("desa") : id ? raw(`kecamatan_${id}`) : raw("kecamatan");
      return Promise.resolve(new Response(body, { status: 200 }));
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

function renderPage(path = "/dashboard") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Where />
        <Routes>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/peta" element={<p data-testid="peta">peta</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return here;
}

/** jsdom's Blob has no .arrayBuffer(); readAsText would drop the BOM, so read the bytes */
const blobBytes = (b: Blob) =>
  new Promise<number[]>((res) => {
    const r = new FileReader();
    r.onload = () => res([...new Uint8Array(r.result as ArrayBuffer)]);
    r.readAsArrayBuffer(b);
  });

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  useMapStore.setState(initialMapState());
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------- DB

describe("DB-01: four KPI from /stats?level=kota; Σ class area = valid area (≤ 0,01 ha)", () => {
  it("class areas add up", () => {
    for (const u of [DATA.kota, ...DATA.kecamatan, ...DATA.desa]) {
      const sum = KELAS_IDS.reduce((s, k) => s + u.kelas[`${k}`].luas_ha, 0);
      expect(Math.abs(sum - u.luas_valid_ha)).toBeLessThanOrEqual(0.01 + 1e-9);
    }
  });
  it("the page shows the API's four values", async () => {
    stubStats();
    renderPage();
    const row = await screen.findByTestId("kpi-row");
    const tiles = within(row).getAllByRole("listitem");
    expect(tiles.map((t) => t.getAttribute("data-kpi"))).toEqual(["wilayah-valid", "taman-eksisting", "sangat-sesuai", "kandidat"]);
    expect(within(row).getAllByTestId("kpi-value").map((e) => e.textContent)).toEqual(["19.120,23 ha", "94,68 ha", "3.308,49 ha", "3.223,08 ha"]);
    expect(KOTA.data.kpi.map((k: { nilai: number }) => k.nilai)).toEqual([19120.23, 94.68, 3308.49, 3223.08]);
  });
  it("a district's KPI come from its own figures", () => {
    const batu = DATA.kecamatan.find((k) => k.id === "batu")!;
    const kpi = kpiFor(batu, DATA.kota.kpi);
    expect(kpi.map((k) => k.nilai)).toEqual([batu.luas_valid_ha, batu.taman_eksisting.luas_ha, batu.kelas["4"].luas_ha, batu.kandidat.luas_ha]);
  });
});

describe("DB-02: class composition per district in --class-1..4 with a tooltip (ha, %, pixels)", () => {
  it("segments use the class tokens and the tooltip gives the three numbers", async () => {
    stubStats();
    renderPage();
    const chart = await screen.findByTestId("composition");
    const rows = chart.querySelectorAll("[data-row]");
    expect(rows).toHaveLength(3);
    for (const k of KELAS_IDS) expect(token(`--class-${k}`)).toMatch(/^#[0-9A-F]{6}$/);
    const seg = rows[0].querySelector('[data-kelas="4"]') as HTMLElement;
    expect(seg.className).toContain("bg-kelas-4");
    fireEvent.mouseMove(seg, { clientX: 10, clientY: 10 });
    const tip = await screen.findByTestId("chart-tooltip");
    const kec = DATA.kecamatan.find((k) => k.id === rows[0].getAttribute("data-row"))!;
    expect(tip.textContent).toContain("ha");
    expect(tip.textContent).toContain("%");
    expect(tip.textContent).toContain(kec.kelas["4"].piksel.toLocaleString("id-ID"));
  });
});

describe("DB-03: 24 villages, sortable by every column, candidate area descending by default", () => {
  it("default order", () => {
    expect(DEFAULT_SORT).toEqual({ key: "kandidat", dir: "desc" });
    const sorted = sortDesa(DATA.desa, "kandidat", "desc");
    expect(sorted).toHaveLength(24);
    const ha = sorted.map((d) => d.kandidat.luas_ha);
    expect(ha).toEqual([...ha].sort((a, b) => b - a));
    expect(sorted.map((d) => d.peringkat_kandidat)).toEqual(sorted.map((_, i) => i + 1));
  });
  it("header buttons sort and set aria-sort", async () => {
    stubStats();
    renderPage();
    const table = await screen.findByTestId("desa-table");
    expect(table.querySelectorAll("tbody tr")).toHaveLength(24);
    const ths = [...table.querySelectorAll("thead th[aria-sort]")];
    expect(ths).toHaveLength(6);
    const kandidat = ths.find((t) => t.textContent!.includes("Kandidat"))!;
    expect(kandidat.getAttribute("aria-sort")).toBe("descending");
    for (const th of ths) {
      fireEvent.click(th.querySelector("button")!);
      expect(th.getAttribute("aria-sort")).not.toBe("none");
    }
    const desa = ths.find((t) => t.textContent!.startsWith("Desa"))!;
    fireEvent.click(desa.querySelector("button")!);
    const names = [...table.querySelectorAll("tbody tr th")].map((e) => e.textContent!);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "id")));
  });
});

describe("DB-04: a row opens /peta?desa={nama} with cnn-kelas on", () => {
  it("navigates and switches the class layer on", async () => {
    stubStats();
    useMapStore.getState().setVisible("cnn-kelas", false);
    const where = renderPage();
    const table = await screen.findByTestId("desa-table");
    const first = sortDesa(DATA.desa, "kandidat", "desc")[0];
    fireEvent.click(table.querySelector(`tbody tr[data-desa="${first.id}"] td:last-child`)!);
    await screen.findByTestId("peta");
    expect(where.path).toBe(desaHref(first.nama));
    expect(desaHref("Oro-oro Ombo")).toBe("/peta?desa=Oro-oro%20Ombo");
    expect(useMapStore.getState().layers["cnn-kelas"].visible).toBe(true);
  });
});

describe("DB-05: the district filter updates every chart and the table on the client, < 200 ms", () => {
  it("selectScope is pure and fast", () => {
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) for (const k of [null, "batu", "bumiaji", "junrejo"]) selectScope(DATA, k);
    expect((performance.now() - t0) / 400).toBeLessThan(2);
    const s = selectScope(DATA, "junrejo");
    expect(s.desa.every((d) => d.kecamatan_id === "junrejo")).toBe(true);
    expect(s.composition.unit).toBe("desa");
    expect(s.histogram).toBe(DATA.kecamatanHistogram.junrejo);
    expect(s.shap[0].meanAbs).toBe(Math.max(...Object.values(DATA.kecamatan.find((k) => k.id === "junrejo")!.shap_mean_abs)));
  });
  it("changing the filter re-renders everything without a new request", async () => {
    const calls = stubStats();
    renderPage();
    await screen.findByTestId("dashboard");
    const before = calls.length;
    const t0 = performance.now();
    act(() => {
      fireEvent.change(screen.getByTestId("kec-filter"), { target: { value: "junrejo" } });
    });
    await waitFor(() => expect(screen.getByTestId("dashboard").dataset.scope).toBe("junrejo"));
    expect(performance.now() - t0).toBeLessThan(200);
    expect(calls.length).toBe(before);
    const n = DATA.desa.filter((d) => d.kecamatan_id === "junrejo").length;
    expect(screen.getByTestId("desa-table").querySelectorAll("tbody tr")).toHaveLength(n);
    expect(screen.getByTestId("composition").querySelectorAll("[data-row]")).toHaveLength(n);
    const kec = DATA.kecamatan.find((k) => k.id === "junrejo")!;
    expect(screen.getAllByTestId("kpi-value")[0].textContent).toBe(`${kec.luas_valid_ha.toLocaleString("id-ID", { minimumFractionDigits: 2 })} ha`);
  });
});

describe("DB-06: index histogram, 20 bins, threshold lines at 0,25 / 0,50 / 0,75 with class labels", () => {
  it("model", () => {
    const m = histogramModel(DATA.kotaHistogram!);
    expect(m.bars).toHaveLength(20);
    expect(m.thresholds).toEqual([0.25, 0.5, 0.75]);
    expect([0, 0.2, 0.25, 0.5, 0.75, 0.95].map((f) => kelasOfBin(f, m.thresholds))).toEqual([1, 1, 2, 3, 4, 4]);
    expect(m.bars.filter((b) => b.cut).map((b) => b.i)).toEqual([0]); // 141.614 px, ten times the next bin
  });
  it("drawn lines and class names", async () => {
    stubStats();
    renderPage();
    const svg = await screen.findByTestId("histogram");
    expect([...svg.querySelectorAll("[data-testid=threshold]")].map((l) => Number(l.getAttribute("data-value")))).toEqual([0.25, 0.5, 0.75]);
    expect([...svg.querySelectorAll("[data-testid=band-label] title")].map((t) => t.textContent)).toEqual(["Tidak Sesuai", "Kurang Sesuai", "Cukup Sesuai", "Sangat Sesuai"]);
    expect(svg.querySelectorAll("[data-bin]")).toHaveLength(20);
    expect(svg.querySelector("[data-testid=threshold]")!.getAttribute("stroke-dasharray")).toBe("6 4");
  });
});

describe("DB-07: global SHAP importance in one neutral colour (#334155)", () => {
  it("every bar is --color-secondary, never the SHAP red or blue", async () => {
    expect(token("--color-secondary")).toBe("#334155");
    stubStats();
    renderPage();
    const chart = await screen.findByTestId("shap-global");
    const bars = chart.querySelectorAll("[data-testid=shap-bar]");
    expect(bars.length).toBeGreaterThan(0);
    for (const b of bars) {
      expect(b.className).toContain("bg-secondary");
      expect(b.className).not.toMatch(/shap-(pos|neg)/);
    }
    const order = [...chart.querySelectorAll("li")].map((li) => li.getAttribute("data-fitur"));
    const ranked = Object.entries(DATA.kota.shap_mean_abs).sort((a, b) => b[1] - a[1]).map(([f]) => f);
    expect(order).toEqual(ranked);
  });
});

describe("DB-08: 'Unduh CSV' exports the village table, UTF-8 BOM and ';'", () => {
  it("content", () => {
    const csv = buildDesaCsv(sortDesa(DATA.desa, "kandidat", "desc"));
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    const lines = csv.slice(1).trim().split("\r\n");
    expect(lines).toHaveLength(25);
    const head = lines[0].split(";");
    for (const l of lines) expect(l.split(";")).toHaveLength(head.length);
    expect(head.slice(0, 4)).toEqual(["peringkat", "desa", "kecamatan", "kandidat_ha"]);
    const first = sortDesa(DATA.desa, "kandidat", "desc")[0];
    expect(lines[1].startsWith(`1;${first.nama};${first.kecamatan};${first.kandidat.luas_ha.toFixed(2).replace(".", ",")};`)).toBe(true);
  });
  it("the button downloads it", async () => {
    stubStats();
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => (blobs.push(b), "blob:x"));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderPage();
    await screen.findByTestId("dashboard");
    fireEvent.click(screen.getByRole("button", { name: "Unduh CSV" }));
    expect(blobs).toHaveLength(1);
    expect((await blobBytes(blobs[0])).slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM
  });
});

describe("DB-09: every chart has a title, a unit, the source and a table for screen readers", () => {
  it("three charts, each complete", async () => {
    stubStats();
    renderPage();
    await screen.findByTestId("dashboard");
    const units = screen.getAllByTestId("chart-unit");
    const sources = screen.getAllByTestId("chart-source");
    const tables = screen.getAllByTestId("chart-table");
    expect(units).toHaveLength(3);
    for (const u of units) expect(u.textContent!.length).toBeGreaterThan(3);
    for (const s of sources) expect(s.textContent).toBe("Sumber: Output 2D-CNN, diolah");
    expect(KOTA.data.sumber).toBe("Sumber: Output 2D-CNN, diolah");
    for (const t of tables) {
      expect(t.className).toContain("sr-only");
      expect(t.querySelector("table caption")).toBeTruthy();
      expect(t.querySelectorAll("tbody tr").length).toBeGreaterThan(0);
      const section = t.closest("section")!;
      expect(section.querySelector("h2")!.textContent!.length).toBeGreaterThan(5);
    }
  });
  it("'Lihat tabel' shows the table to everyone", async () => {
    stubStats();
    renderPage();
    await screen.findByTestId("dashboard");
    const btn = screen.getAllByRole("button", { name: "Lihat tabel" })[0];
    fireEvent.click(btn);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByTestId("chart-table")[0].className).not.toContain("sr-only");
  });
  it("R-09 note is shown", async () => {
    stubStats();
    renderPage();
    expect((await screen.findByTestId("catatan")).textContent).toBe(KOTA.data.catatan);
  });
});
