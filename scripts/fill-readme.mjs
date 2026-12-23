#!/usr/bin/env node
// Writes the README's results block from evidence/claims.json.
//   pnpm readme           rewrite the block
//   pnpm readme --check   exit 1 if the README does not match claims.json
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { current, render } from "./readme-proof.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const path = join(ROOT, "README.md");
const readme = readFileSync(path, "utf8");
const want = render(JSON.parse(readFileSync(join(ROOT, "evidence/claims.json"), "utf8")));
if (process.argv.includes("--check")) {
  if (current(readme) !== want) {
    console.error("README.md does not match evidence/claims.json. Run: pnpm readme");
    process.exit(1);
  }
  console.log("README.md matches evidence/claims.json");
} else {
  writeFileSync(path, readme.replace(current(readme), want));
  console.log("README.md results block written from evidence/claims.json");
}
