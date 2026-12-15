// Copies the processed GeoJSON (EPSG:4326) into public/data/vector, where the
// frontend serves it statically (PRD 2.6). Runs before `dev` and `build`.
// A missing source folder is a warning, not an error: the pipeline may not have run yet.
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../../data/processed/vector", import.meta.url));
const dst = fileURLToPath(new URL("../public/data/vector", import.meta.url));

if (!existsSync(src)) {
  console.warn(`sync-vector: ${src} not found; run \`make pipeline\` first. Skipped.`);
  process.exit(0);
}
mkdirSync(dst, { recursive: true });
let n = 0;
for (const f of readdirSync(src).filter((f) => f.endsWith(".geojson"))) {
  const a = join(src, f), b = join(dst, f);
  if (existsSync(b) && statSync(b).mtimeMs >= statSync(a).mtimeMs && statSync(b).size === statSync(a).size) continue;
  copyFileSync(a, b);
  n++;
}
console.log(`sync-vector: ${n} file(s) copied to public/data/vector`);
