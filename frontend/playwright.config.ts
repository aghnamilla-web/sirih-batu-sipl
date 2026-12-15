/**
 * End-to-end tests (Phase 9). Four browsers for NF-05: Chrome and Edge are the installed channels, Firefox and
 * WebKit are Playwright's builds (WebKit stands in for Safari on Windows; it is not Safari itself).
 *
 *   npx playwright test                   flows, keyboard and axe on every browser (dev server)
 *   npx playwright test --project=perf    latency and first paint on the production build (vite preview --port 8080)
 *
 * The backend is started from backend/.venv unless one already answers on :8000.
 */
import { defineConfig, devices } from "@playwright/test";
import { fileURLToPath } from "node:url";

const BACKEND = fileURLToPath(new URL("../backend", import.meta.url));
const PY = process.platform === "win32" ? ".venv\\Scripts\\python.exe" : ".venv/bin/python";
const desktop = { viewport: { width: 1440, height: 900 } };

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1, // one backend with a /inspect rate limit (NF-07): browsers take turns
  reporter: [["list"], ["json", { outputFile: "../docs/qa/e2e-results.json" }]],
  use: { baseURL: "http://localhost:5173", trace: "retain-on-failure", ...desktop },
  projects: [
    { name: "chrome", testIgnore: /perf\.spec/, use: { ...devices["Desktop Chrome"], ...desktop, channel: "chrome" } },
    { name: "msedge", testIgnore: /perf\.spec/, use: { ...devices["Desktop Edge"], ...desktop, channel: "msedge" } },
    { name: "firefox", testIgnore: /perf\.spec/, use: { ...devices["Desktop Firefox"], ...desktop } },
    { name: "webkit", testIgnore: /perf\.spec/, use: { ...devices["Desktop Safari"], ...desktop } },
    { name: "perf", testMatch: /perf\.spec/, use: { ...devices["Desktop Chrome"], ...desktop, channel: "chrome", baseURL: "http://localhost:8080" } },
  ],
  webServer: [
    {
      command: `${PY} -m uvicorn app.main:app --port 8000`,
      cwd: BACKEND,
      url: "http://localhost:8000/api/v1/health",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    { command: "npm run dev", url: "http://localhost:5173", reuseExistingServer: true, timeout: 60_000 },
  ],
});
