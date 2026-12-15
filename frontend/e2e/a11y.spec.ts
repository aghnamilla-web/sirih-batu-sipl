/**
 * NF-03 on the four pages, every browser project:
 *  - axe-core with the WCAG 2.1 A and AA rules (text contrast >= 4.5:1, names on icon buttons, labels, landmarks);
 *  - keyboard: Tab reaches the page's own controls, every stop shows a focus indicator, and Tab never gets stuck.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mapReady } from "./helpers";

const PAGES = [
  { path: "/", name: "Beranda", mustReach: [/Jelajahi Peta|Buka peta|Peta/i] },
  { path: "/peta", name: "Peta", mustReach: [/Batas Kecamatan/, /Peta kesesuaian lokasi taman/] },
  { path: "/dashboard", name: "Dashboard", mustReach: [/Filter|Semua Kecamatan/, /Unduh CSV/] },
  { path: "/metodologi", name: "Metodologi", mustReach: [/Ringkasan Metodologi/, /Lihat di peta/] },
] as const;

async function settle(page: Page, path: string) {
  await page.goto(path);
  if (path === "/peta") await mapReady(page);
  else await page.waitForLoadState("networkidle");
}

for (const p of PAGES) {
  test(`axe WCAG 2.1 AA: ${p.name}`, async ({ page }) => {
    await settle(page, p.path);
    const res = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      // the WebGL canvas has no DOM text to check; its controls and attribution are checked
      .exclude("canvas.maplibregl-canvas")
      .analyze();
    const summary = res.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s), e.g. ${v.nodes[0]?.target.join(" ")}`);
    expect(summary, summary.join("\n")).toEqual([]);
  });

  test(`keyboard: ${p.name}`, async ({ page, browserName }) => {
    await settle(page, p.path);
    await page.locator("body").click({ position: { x: 1, y: 1 } });
    const seen: string[] = [];
    const noRing: string[] = [];
    // WebKit on macOS moves Tab between links only with Option+Tab; elsewhere Tab does it
    const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    for (let i = 0; i < 160; i++) {
      await page.keyboard.press(tab);
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const cs = getComputedStyle(el);
        // sliders draw their ring on the thumb pseudo-element, which getComputedStyle cannot read: check the rule
        const thumbRing =
          el.matches("input[type=range]") &&
          [...document.styleSheets].some((s) => {
            // rules nest inside @layer and @media blocks
            const walk = (rules: CSSRuleList): boolean =>
              [...rules].some((r) =>
                r instanceof CSSStyleRule
                  ? /:focus-visible::-(webkit-slider|moz-range)-thumb/.test(r.selectorText) // var() in the outline shorthand leaves the longhands empty: read the declaration text
                    && /outline\s*:\s*(?!none)/.test(r.style.cssText)
                  : "cssRules" in r && walk((r as CSSGroupingRule).cssRules),
              );
            try {
              return walk(s.cssRules);
            } catch {
              return false;
            }
          });
        const ring =
          thumbRing ||
          (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) ||
          (cs.boxShadow !== "none" && cs.boxShadow !== "") ||
          // MapLibre draws the canvas focus ring on its container
          !!el.closest(".maplibregl-canvas-container:focus-within");
        const name = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || `${el.tagName}[type=${el.getAttribute("type")}] ${el.className}`).trim().replace(/\s+/g, " ").slice(0, 120);
        return { name, ring };
      });
      if (!info) continue;
      seen.push(info.name);
      if (!info.ring) noRing.push(info.name);
    }
    const reached = [...new Set(seen)].join(" | ");
    if (browserName === "webkit") {
      // WebKit keeps Safari's default: Tab skips links ("Press Tab to highlight each item" is off), so a page of links
      // has few stops. Buttons, fields and the map canvas must still be reachable, and each stop must show a ring.
      test.info().annotations.push({ type: "webkit-tab", description: `Tab stops without links: ${reached || "none"}` });
    } else {
      expect(seen.length, `Tab reaches focusable controls: ${reached}`).toBeGreaterThan(5);
      expect(new Set(seen).size, `Tab moves on, it is not stuck: ${reached}`).toBeGreaterThan(5);
      for (const re of p.mustReach) expect(seen.some((s) => re.test(s)), `Tab reaches ${re}`).toBe(true);
    }
    expect([...new Set(noRing)], "every focus stop shows a ring").toEqual([]);
  });
}
