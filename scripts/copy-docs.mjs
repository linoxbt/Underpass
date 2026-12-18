// Puts the built docs under /docs in the app's static export, so one site serves both.
import { cpSync, existsSync, rmSync } from "node:fs";

const from = "apps/docs/.vitepress/dist";
const to = "apps/web/out/docs";
if (!existsSync(from)) throw new Error(`${from} is missing: build the docs first`);
if (!existsSync("apps/web/out")) throw new Error("apps/web/out is missing: build the app first");
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
console.log(`Copied the docs to ${to}`);
