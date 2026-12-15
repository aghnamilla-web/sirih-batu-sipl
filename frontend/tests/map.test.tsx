// Phase 5 acceptance tests (rule G-10): BM, LY, LG, SR and MI criteria that can be checked without WebGL.
// The rest (rendering, tile highlight, controls) are checked in the browser and in backend/tests/test_tiles.py.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BASEMAPS, BASEMAP_STORAGE_KEY } from "@/config/basemaps";
import { KOTA_BOUNDS, MAX_BOUNDS, MAX_ZOOM, MIN_ZOOM, bufferBounds, clampToBounds } from "@/config/map";
import { LAYERS, LAYER_BY_ID, LAYER_GROUPS, layersInGroup } from "@/config/layers";
import { rasterTileTemplate, renderOrder } from "@/features/map-explorer/mapLayers";
import { legendModel } from "@/features/map-explorer/legendModel";
import { defaultLayerStates, parseUrlState, serializeUrlState } from "@/features/map-explorer/urlState";
import { searchItems } from "@/features/map-explorer/search";
import { Legend } from "@/features/map-explorer/Legend";
import { initialMapState, useMapStore } from "@/stores/useMapStore";
import { lonLatToUtm49S } from "@/lib/utm";

const FRONTEND = process.cwd().endsWith("frontend") ? process.cwd() : resolve("WebGIS 1.0/frontend");
const MANIFEST = resolve(FRONTEND, "../data/processed/manifest.json");

// this Node build has no usable localStorage under jsdom; the store reads globalThis.localStorage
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

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------- basemap

describe("BM-01: three basemaps from OpenFreeMap", () => {
  it("positron, bright and dark, each with a style URL and a thumbnail", () => {
    expect(BASEMAPS.map((b) => b.id)).toEqual(["positron", "bright", "dark"]);
    for (const b of BASEMAPS) {
      expect(b.style).toBe(`https://tiles.openfreemap.org/styles/${b.id}`);
      expect(existsSync(resolve(FRONTEND, "public", b.thumbnail.slice(1)))).toBe(true);
    }
  });
});

describe("BM-03: the dark basemap asks for dark-tuned tiles", () => {
  it("adds ?theme=dark only on dark", () => {
    expect(rasterTileTemplate("cnn-kelas", "positron", null)).not.toContain("theme=");
    expect(rasterTileTemplate("cnn-kelas", "dark", null)).toContain("?theme=dark");
  });
});

describe("BM-04: the basemap choice is restored from localStorage", () => {
  it("uses the stored basemap when the URL names none", () => {
    localStorage.setItem(BASEMAP_STORAGE_KEY, "bright");
    expect(initialMapState("").basemap).toBe("bright");
  });
  it("the URL wins over localStorage", () => {
    localStorage.setItem(BASEMAP_STORAGE_KEY, "bright");
    expect(initialMapState("?bm=dark").basemap).toBe("dark");
  });
  it("an unknown stored value falls back to positron", () => {
    localStorage.setItem(BASEMAP_STORAGE_KEY, "satellite");
    expect(initialMapState("").basemap).toBe("positron");
  });
});

// ---------------------------------------------------------------- layers

describe("LY-01: four groups with their layers, as the PRD lists them", () => {
  it("group titles and the layers inside each, top first", () => {
    expect(LAYER_GROUPS.map((g) => g.title)).toEqual(["Batas Administrasi", "Hasil Pemodelan", "Variabel Y", "Variabel X"]);
    expect(layersInGroup("admin").map((l) => l.id)).toEqual(["admin-kecamatan", "admin-desa"]);
    expect(layersInGroup("model").map((l) => l.id)).toEqual(["cnn-kelas", "cnn-indeks"]);
    expect(layersInGroup("y").map((l) => l.id)).toEqual(["y-taman"]);
    expect(layersInGroup("x")).toHaveLength(6);
    expect(LAYERS).toHaveLength(11);
  });
});

describe("LY-03: draw order follows zIndex", () => {
  it("zIndex values match the PRD, and the map adds them bottom-up", () => {
    const z = Object.fromEntries(LAYERS.map((l) => [l.id, l.zIndex]));
    expect(z).toMatchObject({ "admin-kecamatan": 110, "admin-desa": 100, "cnn-kelas": 90, "cnn-indeks": 80, "y-taman": 70 });
    const order = renderOrder();
    const at = (id: string) => order.findIndex((x) => x.startsWith(id));
    expect(at("x-elevasi")).toBeLessThan(at("cnn-kelas")); // classes stay on top of elevation
    expect(at("cnn-kelas")).toBeLessThan(at("admin-desa"));
    expect(at("admin-desa")).toBeLessThan(at("admin-kecamatan"));
  });
});

describe("LY-04: default visibility and opacity", () => {
  it("only the two admin layers and the class map are on", () => {
    const d = defaultLayerStates();
    const on = Object.entries(d).filter(([, s]) => s.visible).map(([id]) => id).sort();
    expect(on).toEqual(["admin-desa", "admin-kecamatan", "cnn-kelas"]);
    expect(d["cnn-kelas"].opacity).toBe(0.72);
  });
});

describe("LY-05: reset returns layers and basemap to the defaults", () => {
  it("after changes, reset restores them and asks the map to fit the city", () => {
    const s = useMapStore.getState();
    s.setVisible("x-elevasi", true);
    s.setOpacity("cnn-kelas", 0.3);
    s.setBasemap("dark");
    const seq = useMapStore.getState().viewRequest.seq;
    useMapStore.getState().reset();
    const after = useMapStore.getState();
    expect(after.layers).toEqual(defaultLayerStates());
    expect(after.basemap).toBe("positron");
    expect(after.viewRequest).toEqual({ view: null, seq: seq + 1 });
  });
});

describe("LY-06: the map state round-trips through the URL", () => {
  it("serialize then parse gives back layers, opacity, basemap and view", () => {
    const layers = defaultLayerStates();
    layers["x-elevasi"] = { visible: true, opacity: 0.45 };
    const qs = serializeUrlState(layers, "dark", { zoom: 12.4, center: [112.526, -7.876] });
    expect(qs).toBe("layers=admin-kecamatan:100,admin-desa:80,cnn-kelas:72,x-elevasi:45&bm=dark&z=12.4&c=112.5260,-7.8760");
    const back = parseUrlState(`?${qs}`);
    expect(back.layers).toEqual(layers);
    expect(back.basemap).toBe("dark");
    expect(back.view).toEqual({ zoom: 12.4, center: [112.526, -7.876] });
  });
  it("ignores unknown layers and a bad basemap, clamps zoom", () => {
    const back = parseUrlState("?layers=nope:50,cnn-kelas:40&bm=satellite&z=25&c=112.5,-7.8");
    expect(back.layers?.["cnn-kelas"]).toEqual({ visible: true, opacity: 0.4 });
    expect(back.layers?.["admin-desa"].visible).toBe(false);
    expect(back.basemap).toBeUndefined();
    expect(back.view?.zoom).toBe(18);
  });
});

// ---------------------------------------------------------------- legend

function renderLegend() {
  vi.spyOn(globalThis, "fetch").mockImplementation(() =>
    Promise.resolve(new Response(JSON.stringify({ data_version: "t", layers: [] }), { status: 200 })),
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <Legend />
    </QueryClientProvider>,
  );
}

describe("LG-01: the legend lists only visible layers", () => {
  beforeEach(() => useMapStore.setState({ layers: defaultLayerStates(), legendOpen: true }));
  it("shows the three default layers and none of the hidden ones", () => {
    const { container } = renderLegend();
    const ids = [...container.querySelectorAll("[data-legend-id]")].map((n) => n.getAttribute("data-legend-id"));
    expect(ids).toEqual(["admin-kecamatan", "admin-desa", "cnn-kelas"]);
  });
  it("says so when nothing is on", () => {
    useMapStore.setState({ layers: Object.fromEntries(LAYERS.map((l) => [l.id, { visible: false, opacity: 1 }])) });
    renderLegend();
    expect(screen.getByText("Belum ada lapisan yang aktif.")).toBeTruthy();
  });
});

describe("LG-02: class legend shows label and range for every class", () => {
  it("cnn-kelas has the four classes, top class first", () => {
    useMapStore.setState({ layers: defaultLayerStates(), legendOpen: true });
    const { container } = renderLegend();
    const block = container.querySelector('[data-legend-id="cnn-kelas"]') as HTMLElement;
    for (const t of ["Sangat Sesuai", "Cukup Sesuai", "Kurang Sesuai", "Tidak Sesuai", "≥ 0,75", "< 0,25"]) {
      expect(within(block).getByText(t)).toBeTruthy();
    }
  });
});

describe("LG-03: continuous legends take their range from the data", () => {
  it("elevation min/max come from the API legend, not from code", () => {
    const m = legendModel(LAYER_BY_ID["x-elevasi"], [
      { value: 638, color: "#F7F4E9" },
      { value: 2756.4, color: "#3D2B1F" },
    ] as never);
    expect(m.type).toBe("gradient");
    if (m.type === "gradient") expect([m.min, m.max]).toEqual(["638", "2.756"]);
  });
  it("is pending until the API answers", () => {
    expect(legendModel(LAYER_BY_ID["x-elevasi"], null).type).toBe("pending");
  });
  it("quantile classes with no width are left out (PD)", () => {
    const pd = legendModel(LAYER_BY_ID["x-pd"], [
      { min: 0, max: 0 }, { min: 0, max: 0 }, { min: 0, max: 0 }, { min: 0, max: 4.41 }, { min: 4.41, max: 287.86 },
    ] as never);
    expect(pd.type === "rows" && pd.rows.map((r) => r.label)).toEqual(["0,0", "> 0,0 – 4,4", "> 4,4 – 287,9"]);
  });
});

describe("LG-04: the class legend carries its reading note", () => {
  it("note text is the PRD's", () => {
    const m = legendModel(LAYER_BY_ID["cnn-kelas"]);
    expect(m.type === "rows" && m.note).toBe("Makin gelap = makin sesuai untuk taman baru");
  });
});

describe("LG-05: hovering a class asks the tiles to dim the others", () => {
  it("the class map is highlightable and the tile URL carries the class", () => {
    const m = legendModel(LAYER_BY_ID["cnn-kelas"]);
    expect(m.type === "rows" && m.highlightable).toBe(true);
    expect(rasterTileTemplate("cnn-kelas", "positron", 4)).toMatch(/\?highlight=4$/);
    expect(rasterTileTemplate("cnn-kelas", "dark", 4)).toMatch(/\?theme=dark&highlight=4$/);
  });
});

describe("Palette: legend tokens draw the same colours as the tiles", () => {
  const css = readFileSync(resolve(FRONTEND, "src/styles/design-tokens.css"), "utf8");
  // every plain ":root {" block (the light theme), not the [data-basemap] overrides
  const rootBlocks = [...css.matchAll(/(^|\n):root \{([^}]*)\}/g)].map((m) => m[2]).join("\n");
  const vars = Object.fromEntries([...rootBlocks.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  const resolveVar = (name: string, depth = 0): string => {
    const v = vars[name];
    const ref = v?.match(/^var\((--[\w-]+)\)$/);
    return ref && depth < 5 ? resolveVar(ref[1], depth + 1) : (v ?? "").toUpperCase();
  };

  it.skipIf(!existsSync(MANIFEST))("every raster layer matches manifest.json", () => {
    const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
    for (const entry of manifest.layers.filter((l: { render?: unknown }) => l.render)) {
      const cfg = LAYER_BY_ID[entry.id];
      if (!cfg) continue;
      const r = entry.render;
      const L = cfg.legend;
      if (r.type === "categorical" && L.type === "categorical") {
        for (const c of r.classes) {
          const mine = L.classes.find((k) => k.value === c.value);
          if (mine) expect([entry.id, c.value, resolveVar(mine.color)]).toEqual([entry.id, c.value, c.color.toUpperCase()]);
        }
      } else if (L.type === "gradient" || L.type === "steps") {
        const theirs: string[] = (r.colors ?? r.stops?.map((s: [number, string]) => s[1]) ?? []).map((x: string) => x.toUpperCase());
        expect([entry.id, L.colors.map((t) => resolveVar(t))]).toEqual([entry.id, theirs]);
      }
    }
  });
});

// ---------------------------------------------------------------- search

describe("SR-01: village search forgives case and a typo", () => {
  const items = ["Sisir", "Songgokerto", "Temas", "Pesanggrahan", "Sumberejo"].map((name, i) => ({ id: String(i), name, kecamatan: "Batu" }));
  it("exact and prefix hits come first", () => {
    expect(searchItems("sis", items)[0].name).toBe("Sisir");
    expect(searchItems("TEMAS", items)[0].name).toBe("Temas");
  });
  it("a typo still finds the village", () => {
    expect(searchItems("SISR", items)[0].name).toBe("Sisir");
    expect(searchItems("pesangrahan", items)[0].name).toBe("Pesanggrahan");
  });
  it("nonsense finds nothing", () => {
    expect(searchItems("qwxz", items)).toEqual([]);
  });
});

// ---------------------------------------------------------------- map info

describe("MI-03: UTM 49S coordinates", () => {
  it("a point in Batu converts to the expected easting and northing (±1 m)", () => {
    // reference from pyproj, EPSG:4326 → EPSG:32749
    const [e, n] = lonLatToUtm49S(112.52845, -7.87323);
    expect(Math.abs(e - 668504.94)).toBeLessThan(1);
    expect(Math.abs(n - 9129408.8)).toBeLessThan(1);
  });
});

describe("MI-07: the map cannot leave Kota Batu plus a 10 km buffer; zoom 8 to 18 (owner decision)", () => {
  it("zoom range is 8 to 18", () => {
    expect([MIN_ZOOM, MAX_ZOOM]).toEqual([8, 18]);
  });
  it("a centre outside the buffer is pulled back to its edge; inside it is left alone", () => {
    const [w, s, e, n] = MAX_BOUNDS;
    expect(clampToBounds([110, -7.8])).toEqual([w, -7.8]);
    expect(clampToBounds([115, -9])).toEqual([e, s]);
    expect(clampToBounds([112.5, -6])).toEqual([112.5, n]);
    expect(clampToBounds([112.53, -7.86])).toEqual([112.53, -7.86]);
  });
  it("max bounds contain the city with ~10 km on each side", () => {
    const [w, s, e, n] = MAX_BOUNDS;
    const [kw, ks, ke, kn] = KOTA_BOUNDS;
    expect(w).toBeLessThan(kw);
    expect(e).toBeGreaterThan(ke);
    expect((ks - s) * 111.32).toBeCloseTo(10, 0);
    expect((n - kn) * 111.32).toBeCloseTo(10, 0);
    expect(bufferBounds(KOTA_BOUNDS, 0)).toEqual(KOTA_BOUNDS);
  });
});
