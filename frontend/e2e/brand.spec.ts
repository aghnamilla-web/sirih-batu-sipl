/**
 * LP-02: the wordmark shows Bricolage Grotesque letterforms, never a fallback. The logo SVGs carry the letters as
 * outlined paths (no <text>), so no font can stand in for them; the test checks that, and that the hero logo loaded
 * and drew at its size in this browser.
 * MI-06: the basemap attribution is always on screen, as MapLibre's compact AttributionControl.
 * NF-05 (EC-13): a browser without WebGL gets a message on /peta instead of a blank map.
 */
import { expect, test } from "@playwright/test";
import { mapReady } from "./helpers";

test("LP-02 wordmark: outlined letterforms, loaded in the hero", async ({ page, request }) => {
  await page.goto("/");
  const logo = page.locator("main img[alt='SIRIH-BATU']").first();
  await expect(logo).toBeVisible();
  const drawn = await logo.evaluate((img: HTMLImageElement) => ({ ok: img.complete && img.naturalWidth > 0, w: img.getBoundingClientRect().width, src: img.currentSrc }));
  expect(drawn.ok).toBe(true);
  expect(drawn.w).toBeGreaterThanOrEqual(200);
  const svg = await (await request.get(drawn.src)).text();
  expect(svg).toContain("<path");
  expect(svg, "letters are outlines, not live text that could fall back").not.toMatch(/<text[\s>]/);
});

test("MI-06 basemap attribution always visible (compact)", async ({ page }) => {
  await page.goto("/peta");
  await mapReady(page);
  const attrib = page.locator(".maplibregl-ctrl-attrib");
  await expect(attrib).toBeVisible();
  await expect(attrib).toHaveClass(/maplibregl-compact/);
  await expect(attrib.locator(".maplibregl-ctrl-attrib-inner")).toContainText(/OpenStreetMap/);
  // still there after the panel opens and the map moves
  await page.mouse.click(720, 450);
  await page.mouse.wheel(0, -300);
  await expect(attrib).toBeVisible();
});

test("NF-05 without WebGL the map says so and points to the dashboard", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    // a browser without WebGL: every webgl context request returns null
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (/webgl/i.test(type)) return null;
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof orig;
  });
  await page.goto("/peta");
  await expect(page.getByText("Peramban Anda tidak mendukung WebGL.")).toBeVisible();
  await expect(page.getByText(/Peta interaktif membutuhkan WebGL/)).toBeVisible();
  await expect(page.getByRole("link", { name: /Dashboard/i }).last()).toBeVisible();
  await expect(page.locator("canvas.maplibregl-canvas")).toHaveCount(0);
});