// Phase 3 acceptance: the initial JS bundle is 350 KB (gzip) or less, and MapLibre is not in it.
// "Initial" = the entry script plus every chunk it modulepreloads, read from dist/index.html.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist", import.meta.url));
if (!existsSync(join(dist, "index.html"))) {
  console.error("check-bundle: dist/index.html not found. Run `npm run build` first.");
  process.exit(2);
}
const html = readFileSync(join(dist, "index.html"), "utf8");
const initial = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
const LIMIT = 350 * 1024;

const kb = (n) => (n / 1024).toFixed(1).padStart(7) + " KB";
let total = 0;
let fail = false;
console.log("initial chunks (gzip):");
for (const f of [...new Set(initial)]) {
  const buf = readFileSync(join(dist, f));
  const gz = gzipSync(buf, { level: 9 }).length;
  total += gz;
  console.log(`  ${kb(gz)}  ${f}`);
  if (/maplibre/i.test(f) || buf.includes("maplibregl") || buf.includes("maplibre-gl")) {
    console.error(`  FAIL: ${f} contains MapLibre`);
    fail = true;
  }
}
console.log(`  ${kb(total)}  total initial (limit ${LIMIT / 1024} KB)`);

console.log("lazy chunks (gzip):");
for (const f of readdirSync(join(dist, "assets")).filter((f) => f.endsWith(".js") && !initial.includes(`assets/${f}`))) {
  console.log(`  ${kb(gzipSync(readFileSync(join(dist, "assets", f)), { level: 9 }).length)}  assets/${f}`);
}

if (total > LIMIT) { console.error("check-bundle: FAIL, initial bundle over the limit"); fail = true; }
if (fail) process.exit(1);
console.log("check-bundle: PASS");
