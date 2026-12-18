// Bundles the Groth16 prover worker to public/prover.worker.js and the notification service
// worker to public/sw.js.
// Next's bundler emits `new Worker(new URL("./x.ts", import.meta.url))` as raw TypeScript in a
// static export, so the worker is built here with esbuild and loaded by its public path.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

await build({
  absWorkingDir: root,
  entryPoints: ["src/lib/prover/prove.worker.ts"],
  outfile: "public/prover.worker.js",
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  conditions: ["browser"],
  minify: true,
  legalComments: "linked",
  logLevel: "warning",
});

// The service worker is served from the site root so its scope covers the whole app.
await build({
  absWorkingDir: root,
  entryPoints: ["src/sw/sw.ts"],
  outfile: "public/sw.js",
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "none",
  logLevel: "warning",
});
