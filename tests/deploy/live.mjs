#!/usr/bin/env node
// Deploy gate: hits the LIVE site (not a dev server). Asserts HTTP 200, the one sentence, and the
// headline number from evidence/claims.json. Writes the result to evidence/runs/, pass or fail.
//   node tests/deploy/live.mjs [base-url]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const BASE = process.argv[2] ?? "https://underpass.linoxbt.tech";
const claims = JSON.parse(readFileSync(join(ROOT, "evidence/claims.json"), "utf8"));
const headline = claims.claims[claims.headline];

const results = [];
async function check(name, path, mustContain = []) {
  const url = BASE + path;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
    const body = (await r.text()).replace(/<!-- -->/g, "");
    const missing = mustContain.filter((s) => !body.includes(s));
    const ok = r.status === 200 && missing.length === 0;
    results.push({ name, url, status: r.status, ok, missing });
  } catch (e) {
    results.push({ name, url, ok: false, error: e.message });
  }
}

await check("landing shows the one sentence and the headline number", "/", [
  claims.oneSentence,
  `>${headline.value}<`,
]);
await check("bridge page loads", "/app/bridge");
await check("status page loads", "/app/status");
await check("docs load", "/docs/");

const pass = results.every((r) => r.ok);
const at = new Date().toISOString();
const out = join(
  ROOT,
  `evidence/runs/${at.replace(/[:.]/g, "-")}-deploy-${pass ? "PASS" : "FAIL"}.json`,
);
writeFileSync(
  out,
  JSON.stringify(
    {
      run: "tests/deploy/live.mjs",
      at,
      base: BASE,
      result: pass ? "PASS" : "FAIL",
      checks: results,
    },
    null,
    2,
  ) + "\n",
);
for (const r of results)
  console.log(
    `${r.ok ? "PASS" : "FAIL"}  ${r.name}  (${r.status ?? r.error}${r.missing?.length ? `, missing: ${r.missing.join(" | ")}` : ""})`,
  );
console.log(`wrote ${out.slice(ROOT.length + 1)}`);
process.exit(pass ? 0 : 1);
