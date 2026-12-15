/**
 * The four user flows of PRD 1.5, one test per persona, on every browser project (NF-05).
 * Each test also checks the persona's success indicator where it is a time ("< 2 menit", "< 10 menit").
 */
import { expect, test, type Page } from "@playwright/test";
import { POINTS, clickMapCentre, inspect, mapReady, mapUrl } from "./helpers";

/** Pixel position of a point on the current map (dev build exposes the map). */
async function pixelOf(page: Page, p: { lat: number; lon: number }) {
  const canvas = page.locator("canvas.maplibregl-canvas");
  const box = (await canvas.boundingBox())!;
  const xy = await page.evaluate(([lon, lat]) => {
    const m = (window as unknown as { __sirihMap: { project(ll: [number, number]): { x: number; y: number } } }).__sirihMap;
    const q = m.project([lon, lat]);
    return { x: q.x, y: q.y };
  }, [p.lon, p.lat] as const);
  return { x: box.x + xy.x, y: box.y + xy.y };
}

test("Dosen penguji: audit tiga titik kontras, lalu Spatial CV di Metodologi", async ({ page }) => {
  const t0 = Date.now();
  for (const id of ["taman", "sisir", "tepi"] as const) {
    const panel = await inspect(page, POINTS[id]);
    // base value, SHAP direction and the physical values are all on the panel
    await expect(panel.getByText("base value", { exact: true }).first()).toBeVisible();
    await expect(panel.getByTestId("waterfall")).toBeVisible();
    // physical values beside each factor (elevation in mdpl, slope in degrees)
    await expect(panel.getByTestId("waterfall")).toContainText(/mdpl/);
    const idx = Number((await panel.getByTestId("indeks").textContent())?.replace(",", "."));
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(idx).toBeLessThanOrEqual(1);
  }
  await page.goto("/metodologi#akurasi");
  await expect(page.getByTestId("block-auc")).toBeVisible();
  await expect(page.getByTestId("metrics-table")).toContainText("Spatial Block CV");
  expect(Date.now() - t0).toBeLessThan(2 * 60_000);
});

test("Mahasiswa PWK: batas desa, bandingkan dua titik, salin angka ke CSV", async ({ page }) => {
  await page.goto(mapUrl(POINTS.taman));
  await mapReady(page);
  const desa = page.getByRole("switch", { name: /Batas Desa\/Kelurahan/ });
  if ((await desa.getAttribute("aria-checked")) !== "true") await desa.click();
  await expect(desa).toHaveAttribute("aria-checked", "true");
  await expect(page).toHaveURL(/admin-desa:/);

  await clickMapCentre(page);
  const panel = page.getByTestId("right-panel");
  await expect(panel.getByTestId("indeks")).toBeVisible();
  await panel.getByRole("button", { name: "Pin untuk dibandingkan" }).click();
  await expect(panel.getByRole("button", { name: "Di-pin sebagai 1" })).toBeVisible();

  const b = await pixelOf(page, POINTS.sisir);
  await page.mouse.click(b.x, b.y);
  await expect(panel.getByRole("button", { name: "Pin untuk dibandingkan" })).toBeVisible();
  await panel.getByRole("button", { name: "Pin untuk dibandingkan" }).click();

  await panel.getByRole("button", { name: /Bandingkan titik yang di-pin \(2\)/ }).click();
  const table = page.getByRole("table", { name: "Perbandingan titik yang di-pin" });
  await expect(table.getByLabel("Titik 1", { exact: true })).toBeVisible();
  await expect(table.getByLabel("Titik 2", { exact: true })).toBeVisible();

  await panel.getByRole("button", { name: /Kembali ke inspeksi titik/ }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: "CSV" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
});

test("Perencana Bappeda/DLH: peringkat desa, filter kecamatan, ekspor, buka di peta", async ({ page }) => {
  await page.goto("/dashboard");
  const table = page.getByTestId("desa-table");
  await expect(table).toBeVisible();
  const kec = page.getByTestId("kec-filter");
  const option = await kec.locator("option").nth(1).getAttribute("value");
  await kec.selectOption(option!);
  await expect(page).toHaveURL(new RegExp(`kec=${option}`));

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Unduh CSV" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^sirih-batu-desa.*\.csv$/);

  // five priority villages are visible at once, ranked by candidate area
  const rows = table.locator("tbody tr");
  expect(await rows.count()).toBeGreaterThanOrEqual(5);
  const first = rows.first().getByRole("link");
  const name = (await first.textContent())!.trim();
  await first.click();
  await expect(page).toHaveURL(new RegExp(`/peta\\?desa=${encodeURIComponent(name)}`));
  await mapReady(page);
});

test("Konsultan kawasan: klik persil, baca faktor pendorong, simpan grafik", async ({ page }) => {
  const t0 = Date.now();
  const panel = await inspect(page, POINTS.sisir);
  await expect(panel.getByText("Faktor penjelas (SHAP)")).toBeVisible();
  const narasi = (await panel.getByTestId("narasi").textContent())?.trim() ?? "";
  expect(narasi.length).toBeGreaterThan(40);
  const [png] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: "PNG" }).click()]);
  expect(png.suggestedFilename()).toMatch(/\.png$/);
  expect(Date.now() - t0).toBeLessThan(10 * 60_000);
});
