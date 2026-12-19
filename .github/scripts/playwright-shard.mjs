#!/usr/bin/env node
// Prints the spec files for one CI shard of tests/e2e, balanced by the relative runtimes in playwright-weights.json.
// Playwright's own --shard cuts the suite by test count, which put the heavy files (admin, a11y, automations,
// inbox, comments) in the same shard and left the others to finish in half the time. Weights are seconds from a
// local Chromium run; a new spec file not in the weights gets the average weight, so it still runs.
//
// Usage: node .github/scripts/playwright-shard.mjs <chromium|engines> <shard> <total>
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const [suite, shardArg, totalArg] = process.argv.slice(2);
const shard = Number(shardArg);
const total = Number(totalArg);
if ((suite !== "chromium" && suite !== "engines") || !Number.isInteger(shard) || !Number.isInteger(total) || shard < 1 || total < 1 || shard > total) {
  console.error("usage: playwright-shard.mjs <chromium|engines> <shard> <total>");
  process.exit(2);
}

const weights = JSON.parse(readFileSync(join(root, ".github", "scripts", "playwright-weights.json"), "utf8"));
const suiteWeights = weights[suite];
const known = new Set([...Object.keys(weights.chromium), ...Object.keys(weights.engines)]);
const all = readdirSync(join(root, "tests", "e2e")).filter((f) => f.endsWith(".spec.ts")).sort();
// Files with no tests of this suite are left out, unless the file is new and has no weight anywhere yet.
const files = all.filter((f) => f in suiteWeights || !known.has(f));
const positive = Object.values(suiteWeights).filter((w) => w > 0);
const average = positive.reduce((a, b) => a + b, 0) / Math.max(1, positive.length);
const weight = (f) => suiteWeights[f] ?? average;

// These three answer brain's public routes with a server on port 8080, so keep them in separate shards, each in one
// worker (mode "default" in the spec).
const pinned = suite === "chromium" ? { "bio.spec.ts": 0, "wall.spec.ts": 1, "team-slug-redirect.spec.ts": 2 } : {};

const loads = Array.from({ length: total }, () => 0);
const lists = Array.from({ length: total }, () => []);
const placed = new Set();
for (const [file, index] of Object.entries(pinned)) {
  if (index < total && files.includes(file)) {
    lists[index].push(file);
    loads[index] += weight(file);
    placed.add(file);
  }
}
for (const file of files.filter((f) => !placed.has(f)).sort((a, b) => weight(b) - weight(a) || a.localeCompare(b))) {
  let lightest = 0;
  for (let i = 1; i < total; i++) if (loads[i] < loads[lightest]) lightest = i;
  lists[lightest].push(file);
  loads[lightest] += weight(file);
}
if (process.env.PLAYWRIGHT_SHARDS_DEBUG) console.error(loads.map((l, i) => `shard ${i + 1}: ${l.toFixed(1)}s, ${lists[i].length} files`).join("\n"));
for (const file of lists[shard - 1]) console.log(join("tests", "e2e", file));
