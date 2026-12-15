// Phase 4 acceptance tests (rule G-10): LP-01, LP-03, LP-04, LP-05, LP-06, LP-09.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AccuracyCards } from "@/features/landing/AccuracyCards";
import { Hero } from "@/features/landing/Hero";
import { Footer } from "@/components/Footer";
import card from "./fixtures/model_card.sample.json";

// vitest runs with root = frontend/ (vite.config.ts)
const SRC = resolve(process.cwd().endsWith("frontend") ? "src" : "WebGIS 1.0/frontend/src");

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("LP-03: no metric is hard-coded in src/", () => {
  it("grep 0.9213 in src/ returns nothing", () => {
    const hits: string[] = [];
    const walk = (d: string) =>
      readdirSync(d).forEach((f) => {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (readFileSync(p, "utf8").includes("0.9213")) hits.push(p);
      });
    walk(SRC);
    expect(hits).toEqual([]);
  });
});

describe("LP-04: the six figures from /api/v1/model", () => {
  it("shows AUC, accuracy, recall, F1, spatial CV and the RF baseline in id-ID format", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => ok(card));
    wrap(<AccuracyCards />);
    const region = await screen.findByRole("region", { name: "Akurasi Model" });
    await waitFor(() => expect(region.textContent).toContain("0,921"));
    const text = region.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("0,921"); // ROC-AUC
    expect(text).toContain("82,8 %"); // accuracy
    expect(text).toContain("87,2 %"); // recall Taman
    expect(text).toContain("0,716"); // F1 Taman
    expect(text).toContain("0,828 ± 0,081"); // spatial block CV
    expect(text).toContain("0,917"); // RF baseline
    expect(text).toContain("n = 157");
  });
});

describe("LP-06: /api/v1/model fails", () => {
  it("shows the skeleton, then the retry message", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(new Response("{}", { status: 503 })));
    wrap(<AccuracyCards />);
    expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true");
    // useModelCard retries once (about 1 s) before it reports the error
    const alert = await screen.findByRole("alert", undefined, { timeout: 5000 });
    expect(alert.textContent!.replace(/\s+/g, " ").trim()).toBe("Metrik belum dapat dimuat — Coba lagi");
    expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy();
  });
});

describe("LP-01 and LP-05: the hero", () => {
  it("shows logo-primary-dark at 320 px (200 px below lg) and links the actions in the SPA", () => {
    wrap(<Hero />);
    const logo = screen.getByRole("img", { name: "SIRIH-BATU" });
    expect(logo.getAttribute("src")).toMatch(/logo-primary-dark/);
    expect(logo.className).toContain("lg:w-[320px]");
    expect(logo.className).toContain("w-[200px]");
    expect(screen.getByRole("link", { name: "Jelajahi WebGIS" }).getAttribute("href")).toBe("/peta");
    expect(screen.getByRole("link", { name: "Pelajari Metodologi" }).getAttribute("href")).toBe("/metodologi");
  });
});

describe("LP-09: the footer attribution", () => {
  it("carries the OpenFreeMap attribution verbatim and the research data source", () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => ok({ status: "ok", data_version: "x", model_version: null }));
    wrap(<Footer />);
    const text = screen.getByRole("contentinfo").textContent!.replace(/\s+/g, " ");
    expect(text).toContain("© OpenFreeMap · © OpenMapTiles · Data © OpenStreetMap contributors");
    expect(text).toContain("Data penelitian.");
  });
});
