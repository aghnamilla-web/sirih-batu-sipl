/**
 * PRD 6.3, the browser side, on the production build (vite preview on :8080, the compose frontend origin):
 *  - first meaningful map paint of /peta at 10 Mbps, cold cache: <= 3 s;
 *  - click -> complete panel (LAN): <= 500 ms.
 * Results go to docs/qa/latency-browser.json.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { POINTS, mapUrl } from "./helpers";

const OUT = fileURLToPath(new URL("../../docs/qa/latency-browser.json", import.meta.url));
const results: Record<string, unknown> = { measured_at: new Date().toISOString(), base: "http://localhost:8080 (vite preview of npm run build)" };

test.afterAll(() => {
  mkdirSync(fileURLToPath(new URL("../../docs/qa", import.meta.url)), { recursive: true });
  writeFileSync(OUT, JSON.stringify(results, null, 2));
});

test("first meaningful map paint of /peta at 10 Mbps <= 3 s", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 20, downloadThroughput: (10e6 / 8), uploadThroughput: (5e6 / 8) });

  let firstModelTile = 0;
  let lastTile = 0;
  const t0 = Date.now();
  page.on("requestfinished", (r) => {
    const u = r.url();
    if (/\/tiles\/cnn-kelas\//.test(u) && !firstModelTile) firstModelTile = Date.now() - t0;
    if (/\/tiles\/|tiles\.openfreemap|\.pbf/.test(u)) lastTile = Date.now() - t0;
  });
  await page.goto("/peta");
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  await page.waitForLoadState("networkidle");
  const idle = Date.now() - t0;
  results.first_paint_10mbps = { first_class_tile_ms: firstModelTile, last_tile_ms: lastTile, network_idle_ms: idle, budget_ms: 3000 };
  // the class layer is on screen once its first tile is in; every visible tile by the last one
  expect(firstModelTile).toBeGreaterThan(0);
  expect(lastTile).toBeLessThanOrEqual(3000);
});

test("click -> complete panel <= 500 ms", async ({ page }) => {
  await page.goto(mapUrl(POINTS.sisir));
  const canvas = page.locator("canvas.maplibregl-canvas");
  await expect(canvas).toBeVisible();
  await page.waitForLoadState("networkidle");
  const box = (await canvas.boundingBox())!;
  const ms: number[] = [];
  // the first click also loads the inspector chunk; then five more points around it, 30 px apart
  const panel = page.getByTestId("right-panel");
  const done = async () => {
    // complete = the coordinate of this click is shown and nothing on the panel is still loading
    await expect(panel.locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(panel.getByTestId("indeks").or(panel.getByTestId("nodata"))).toBeVisible();
  };
  for (const [dx, dy] of [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30], [30, 30]]) {
    const coord = panel.getByTestId("koordinat");
    const coordBefore = (await coord.count()) ? ((await coord.textContent()) ?? "") : "";
    const t = Date.now();
    await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy);
    await expect(panel.getByTestId("koordinat")).not.toHaveText(coordBefore || "__none__");
    await done();
    ms.push(Date.now() - t);
    await page.waitForTimeout(250); // stay clear of the click debounce and the rate limit
  }
  const sorted = [...ms].sort((a, b) => a - b);
  results.click_to_panel = { samples_ms: ms, first_click_ms: ms[0], max_ms: sorted[sorted.length - 1], budget_ms: 500 };
  expect(sorted[sorted.length - 1]).toBeLessThanOrEqual(500);
});
