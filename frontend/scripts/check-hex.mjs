// Phase 3 acceptance: `grep -r "#[0-9A-Fa-f]\{6\}" src/features src/components` returns no result (rule G-6).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dirs = ["src/features", "src/components"].map((d) => join(root, d));
const HEX = /#[0-9A-Fa-f]{6}/g;
const hits = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else readFileSync(p, "utf8").split(/\r?\n/).forEach((line, i) => {
      for (const m of line.matchAll(HEX)) hits.push(`${relative(root, p)}:${i + 1}  ${m[0]}`);
    });
  }
}
dirs.forEach(walk);

if (hits.length) {
  console.error(`check-hex: FAIL, ${hits.length} hard-coded HEX value(s):\n` + hits.join("\n"));
  process.exit(1);
}
console.log("check-hex: PASS, no HEX values in src/features or src/components");
