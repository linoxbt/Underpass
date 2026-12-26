#!/usr/bin/env node
// Writes the README's results blocks, and every marked number, from evidence/claims.json.
//   pnpm readme           rewrite the block
//   pnpm readme --check   exit 1 if the README does not match claims.json
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ALL_END,
  ALL_START,
  LIMITS_END,
  LIMITS_START,
  current,
  render,
  renderAll,
  renderUnverified,
  sourceCounts,
  codeConstants,
} from "./readme-proof.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const path = join(ROOT, "README.md");
const readme = readFileSync(path, "utf8");
const claims = JSON.parse(readFileSync(join(ROOT, "evidence/claims.json"), "utf8"));
/**
 * Numbers in the hand-written sections are marked `<!--n:PATH-->value<!--/n-->`, where PATH is a
 * dotted path into claims.json (`claims.bridge_out_same_size.value`). `PATH#k` takes the k-th
 * whole number in that text, so `claims.bridge_out_unlinked.unit#1` is the 3 of "of 3 addresses".
 * `derived.public` and `derived.files` count the VERIFIED claims checked from public data and
 * from files in this repo; `derived.browserPassed` and `derived.browserTotal` are the browser test's passed and total counts. The marks
 * don't show on GitHub. `code.*` are the product rules in packages/core/src (see codeConstants).
 */
const MARK = /<!--n:([\w.]+)(?:#(\d+))?-->([^<]*)<!--\/n-->/g;
function fillMarks(text) {
  return text.replace(MARK, (_, path, k) => {
    const derived = {
      ...sourceCounts(claims),
      browserPassed: claims.gates.browser.passed,
      browserTotal: claims.gates.browser.total,
    };
    const root = { ...claims, derived, code: codeConstants() };
    const v = path.split(".").reduce((o, key) => (o == null ? o : o[key]), root);
    if (v === undefined || v === null) throw new Error(`README mark ${path}: not in claims.json`);
    let out = String(v);
    if (k) {
      const nums = out.match(/\d[\d,.]*/g) ?? [];
      const hit = nums[Number(k) - 1];
      if (hit === undefined)
        throw new Error(`README mark ${path}#${k}: no number ${k} in "${out}"`);
      out = hit;
    }
    return `<!--n:${path}${k ? `#${k}` : ""}-->${out}<!--/n-->`;
  });
}

const want = render(claims);
const limitsPath = join(ROOT, "docs/limits.md");
const limits = readFileSync(limitsPath, "utf8");
const wantLimits = renderUnverified(claims);
const wantAll = renderAll(claims);
if (process.argv.includes("--check")) {
  if (
    current(readme) !== want ||
    current(limits, LIMITS_START, LIMITS_END) !== wantLimits ||
    current(readme, ALL_START, ALL_END) !== wantAll ||
    fillMarks(readme) !== readme
  ) {
    console.error("README.md does not match evidence/claims.json. Run: pnpm readme");
    process.exit(1);
  }
  console.log("README.md matches evidence/claims.json");
} else {
  writeFileSync(
    path,
    fillMarks(
      readme.replace(current(readme), want).replace(current(readme, ALL_START, ALL_END), wantAll),
    ),
  );
  writeFileSync(limitsPath, limits.replace(current(limits, LIMITS_START, LIMITS_END), wantLimits));
  console.log("README.md results block written from evidence/claims.json");
}
