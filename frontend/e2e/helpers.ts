import { expect, type Page } from "@playwright/test";

/** Points from tests/fixtures/inspect_*.json (real /inspect answers): a park, a candidate pixel, an edge pixel. */
export const POINTS = {
  taman: { lat: -7.8712, lon: 112.5262 },
  sisir: { lat: -7.87323, lon: 112.52845 },
  tepi: { lat: -7.846532, lon: 112.494076 },
} as const;
export type PointId = keyof typeof POINTS;

/** /peta centred on a point; the class layer and the admin lines as they default. */
export const mapUrl = (p: { lat: number; lon: number }, z = 15) => `/peta?z=${z}&c=${p.lon},${p.lat}`;

/** The map canvas, once the style and its first tiles are in (dev build: window.__sirihMap). */
export async function mapReady(page: Page) {
  const canvas = page.locator("canvas.maplibregl-canvas");
  await expect(canvas).toBeVisible();
  await page.waitForFunction(
    () => {
      const m = (window as unknown as { __sirihMap?: { isStyleLoaded(): boolean; areTilesLoaded(): boolean } }).__sirihMap;
      return !!m && m.isStyleLoaded() && m.areTilesLoaded();
    },
    undefined,
    { timeout: 30_000 },
  );
  return canvas;
}

/** Click the centre of the canvas, which is the map centre set by mapUrl. */
export async function clickMapCentre(page: Page) {
  const canvas = page.locator("canvas.maplibregl-canvas");
  const box = await canvas.boundingBox();
  if (!box) throw new Error("no canvas box");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/** Open /peta on a point and inspect it; resolves when the panel shows the index. */
export async function inspect(page: Page, p: { lat: number; lon: number }) {
  await page.goto(mapUrl(p));
  await mapReady(page);
  await clickMapCentre(page);
  const panel = page.getByTestId("right-panel");
  await expect(panel.getByTestId("indeks")).toBeVisible();
  return panel;
}
