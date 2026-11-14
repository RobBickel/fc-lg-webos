// Fails if the built JS bundle grows more than the tolerance over the measured baseline.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
const b = JSON.parse(readFileSync("perf-budgets.json", "utf8"));
const js = readdirSync("dist/assets").filter((f) => f.endsWith(".js")).map((f) => readFileSync(`dist/assets/${f}`));
const raw = js.reduce((n, buf) => n + buf.length, 0), gz = js.reduce((n, buf) => n + gzipSync(buf).length, 0);
let failed = false;
for (const [name, actual, base] of [["jsBytes", raw, b.bundle.jsBytes.baseline], ["jsGzipBytes", gz, b.bundle.jsGzipBytes.baseline]]) {
  const limit = Math.round(base * (1 + b.tolerance)), ok = actual <= limit;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${actual} (baseline ${base}, limit ${limit})`);
  failed ||= !ok;
}
process.exit(failed ? 1 : 0);
