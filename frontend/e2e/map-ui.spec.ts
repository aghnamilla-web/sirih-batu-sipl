/**
 * Map and landing criteria that need a real map (WebGL) to check, one test each (G-10):
 * LP-07, BM-02, BM-05, LY-02, MI-01, MI-02, MI-04, MI-05, MI-08.
 * Uses the dev-only window.__sirihMap handle to read the live style.
 */
import { expect, test, type Page } from "@playwright/test";
import { mapReady } from "./helpers";

type Snap = { layers: string[]; firstBasemapSymbol: number; opacity: Record<string, unknown>; vis: Record<string, unknown>; z: number; c: [number, number] };

async function snap(page: Page): Promise<Snap> {
  return page.evaluate(() => {
    const m = (window as unknown as { __sirihMap: import("maplibre-gl").Map }).__sirihMap;
    const ls = m.getStyle().layers;
    const ours = /^(x-|y-|cnn-|admin-)/;
    const opacity: Record<string, unknown> = {};
    const vis: Record<string, unknown> = {};
    for (const l of ls) if (ours.test(l.id)) {
      opacity[l.id] = l.type === "raster" ? m.getPaintProperty(l.id, "raster-opacity") : null;
      vis[l.id] = m.getLayoutProperty(l.id, "visibility") ?? "visible";
    }
    const c = m.getCenter();
    return {
      layers: ls.map((l) => l.id),
      firstBasemapSymbol: ls.findIndex((l) => l.type === "symbol" && !ours.test(l.id)),
      opacity, vis, z: m.getZoom(), c: [c.lng, c.lat] as [number, number],
    };
  });
}

const infoBar = (page: Page) => page.getByRole("group", { name: "Informasi peta" });

test("LP-07 Sekilas Hasil shows the four class areas (ha and %) from /stats?level=kota", async ({ page, request }) => {
  const api = (await (await request.get("http://localhost:8000/api/v1/stats?level=kota")).json()).data;
  await page.goto("/");
  const table = page.getByRole("table", { name: /Luas kelas kesesuaian/ });
  await table.scrollIntoViewIfNeeded();
  for (const k of ["1", "2", "3", "4"]) {
    const pct = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(api.kelas[k].persen);
    await expect(table.getByRole("row", { name: new RegExp(api.kelas[k].label) })).toContainText(`${pct} %`);
  }
});

test("BM-02 switching basemap keeps layers, opacity, visibility, order and position", async ({ page }) => {
  await page.goto("/peta?layers=admin-kecamatan:100,cnn-kelas:40,x-elevasi:65&bm=positron&z=12.5&c=112.53,-7.86");
  await mapReady(page);
  const before = await snap(page);
  await page.getByRole("radio", { name: /Dark/ }).click();
  await expect.poll(() => page.evaluate(() => document.querySelector("[data-basemap]")?.getAttribute("data-basemap"))).toBe("dark");
  await mapReady(page);
  const after = await snap(page);
  const ours = (s: Snap) => s.layers.filter((id) => /^(x-|y-|cnn-|admin-)/.test(id));
  expect(ours(after)).toEqual(ours(before));
  expect(after.opacity).toEqual(before.opacity);
  expect(after.vis).toEqual(before.vis);
  expect(after.z).toBeCloseTo(before.z, 5);
  expect(after.c[0]).toBeCloseTo(before.c[0], 6);
  expect(after.c[1]).toBeCloseTo(before.c[1], 6);
});

test("BM-05 thematic rasters sit below the basemap's first label layer", async ({ page }) => {
  await page.goto("/peta");
  await mapReady(page);
  const s = await snap(page);
  expect(s.firstBasemapSymbol).toBeGreaterThan(0);
  for (const id of s.layers.filter((l) => /^(x-|y-|cnn-)/.test(l))) {
    expect(s.layers.indexOf(id), id).toBeLessThan(s.firstBasemapSymbol);
  }
});

test("LY-02 each layer has a switch and a 0-100 % opacity slider in 5 % steps, applied to the map", async ({ page }) => {
  await page.goto("/peta");
  await mapReady(page);
  const row = page.locator("li[data-layer-id='x-elevasi']");
  await row.getByRole("switch").click();
  const slider = row.getByRole("slider", { name: "Opasitas Elevasi" });
  await expect(slider).toBeEnabled();
  await expect(slider).toHaveAttribute("min", "0");
  await expect(slider).toHaveAttribute("max", "100");
  await expect(slider).toHaveAttribute("step", "5");
  await slider.focus();
  await page.keyboard.press("Home");
  for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveValue("45");
  await expect.poll(async () => (await snap(page)).opacity["x-elevasi"]).toBeCloseTo(0.45, 5);
  await expect.poll(async () => (await snap(page)).vis["x-elevasi"]).toBe("visible");
});

test("MI-01 metric scale bar bottom-left, changes with zoom", async ({ page }) => {
  await page.goto("/peta?z=11&c=112.53,-7.86");
  await mapReady(page);
  const scale = page.locator(".maplibregl-ctrl-bottom-left .maplibregl-ctrl-scale");
  await expect(scale).toBeVisible();
  const t0 = await scale.textContent();
  expect(t0).toMatch(/\d+\s?(k?m)$/);
  await page.getByRole("button", { name: "Perbesar" }).click();
  await page.getByRole("button", { name: "Perbesar" }).click();
  await expect(scale).not.toHaveText(t0!);
});

test("MI-02 cursor lat/lon with 5 decimals follows the mouse", async ({ page }) => {
  await page.goto("/peta");
  await mapReady(page);
  const box = (await page.locator("canvas.maplibregl-canvas").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const cell = infoBar(page);
  // coordinates keep the decimal point (a coordinate convention), unlike the id-ID figures elsewhere
  await expect(cell).toContainText(/-7\.\d{5}, 112\.\d{5}/);
  const a = await cell.textContent();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40);
  await expect(cell).not.toHaveText(a!);
});

test("MI-04 zoom (1 decimal) and the active basemap in the info bar", async ({ page }) => {
  await page.goto("/peta?z=12.5&bm=positron&c=112.53,-7.86");
  await mapReady(page);
  await expect(infoBar(page)).toContainText(/Zoom\s*12,5/);
  await expect(infoBar(page)).toContainText(/Peta dasar\s*Positron/);
  await page.getByRole("radio", { name: /Bright/ }).click();
  await expect(infoBar(page)).toContainText(/Peta dasar\s*Bright/);
});

test("MI-05 zoom, compass, fullscreen and home controls", async ({ page }) => {
  await page.goto("/peta?z=12&c=112.53,-7.86");
  await mapReady(page);
  for (const name of ["Perbesar", "Perkecil", "Kembalikan arah ke utara", "Layar penuh", "Tampilkan seluruh Kota Batu"]) {
    await expect(page.getByRole("button", { name })).toBeVisible();
  }
  const z0 = (await snap(page)).z;
  await page.getByRole("button", { name: "Perbesar" }).click();
  await expect.poll(async () => (await snap(page)).z).toBeGreaterThan(z0 + 0.5);
  await page.getByRole("button", { name: "Tampilkan seluruh Kota Batu" }).click();
  await expect.poll(async () => (await snap(page)).z, { timeout: 5000 }).toBeLessThan(z0);
});

test("MI-08 info bar shows the data resolution and CRS", async ({ page }) => {
  await page.goto("/peta?z=12&c=112.53,-7.86");
  await mapReady(page);
  await expect(infoBar(page)).toContainText("30 m/piksel");
  await expect(infoBar(page)).toContainText("EPSG:32749 → disajikan EPSG:3857");
});
