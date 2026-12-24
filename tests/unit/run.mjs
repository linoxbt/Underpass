#!/usr/bin/env node
// Unit gate: runs every package's vitest suite (pnpm -r test) and records the counts in
// evidence/runs/, pass or fail. The suites live next to the code: packages/core/src/**/*.test.ts
// (the pure rules: state machine, withdraw gate, split plan, quote and intent checks, codecs),
// apps/web/src/**/*.test.ts, apps/push/src/**/*.test.ts and packages/live/src/**/*.test.ts.
import { spawnSync } from "node:child_process";
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const r = spawnSync("pnpm", ["-r", "test"], { cwd: ROOT, encoding: "utf8" });
const out = (r.stdout ?? "") + (r.stderr ?? "");
const suites = {};
for (const m of out.matchAll(/(\S+) test:\s+Tests\s+(\d+) passed \((\d+)\)/g))
  suites[m[1]] = { tests: Number(m[2]) };
for (const m of out.matchAll(/(\S+) test:\s+Test Files\s+(\d+) passed \((\d+)\)/g))
  (suites[m[1]] ??= {}).files = Number(m[2]);
const total = Object.values(suites).reduce(
  (a, s) => ({ tests: a.tests + (s.tests ?? 0), files: a.files + (s.files ?? 0) }),
  { tests: 0, files: 0 },
);
/** The commit this run tested, and whether the working tree had changes on top of it. */
function gitState() {
  try {
    const commit = execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim();
    const dirty = execSync("git status --porcelain", { cwd: ROOT }).toString().trim() !== "";
    return { commit, dirty };
  } catch {
    return { commit: null };
  }
}

const pass = r.status === 0;
const at = new Date().toISOString();
const file = join(
  ROOT,
  `evidence/runs/${at.replace(/[:.]/g, "-")}-unit-${pass ? "PASS" : "FAIL"}.json`,
);
writeFileSync(
  file,
  JSON.stringify(
    {
      run: "pnpm -r test (vitest)",
      at,
      ...gitState(),
      result: pass ? "PASS" : "FAIL",
      suites,
      total,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  `${pass ? "PASS" : "FAIL"}: ${total.tests} tests in ${total.files} files; wrote ${file.slice(ROOT.length + 1)}`,
);
process.exit(pass ? 0 : 1);
