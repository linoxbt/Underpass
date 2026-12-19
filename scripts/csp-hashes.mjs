// Writes apps/web/out/_headers: for every exported page, the site's Content-Security-Policy
// with 'unsafe-inline' in script-src replaced by the SHA-256 hashes of that page's own inline
// scripts (Next's bootstrap, VitePress's theme script). An injected inline script then has no
// matching hash and doesn't run. The policy is the one in netlify.toml, so the two can't drift.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const OUT = "apps/web/out";
const toml = readFileSync("netlify.toml", "utf8");
const base = /Content-Security-Policy = "([^"]+)"/.exec(toml)?.[1];
if (!base) throw new Error("netlify.toml has no Content-Security-Policy");
if (!/script-src [^;]*'unsafe-inline'/.test(base)) {
  throw new Error("netlify.toml's script-src no longer has 'unsafe-inline' to replace");
}

function pages(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return pages(p);
    return name.endsWith(".html") ? [p] : [];
  });
}

/** Request paths Netlify serves this file for (pretty URLs, with and without the extension). */
function routes(file) {
  const rel = `/${relative(OUT, file).split("\\").join("/")}`;
  if (rel === "/404.html" || rel === "/_not-found.html" || rel === "/docs/404.html") return [];
  const bare = rel.replace(/\.html$/, "");
  if (bare.endsWith("/index")) {
    const dir = bare.slice(0, -"index".length);
    return [dir, rel, ...(dir === "/" ? [] : [dir.slice(0, -1)])];
  }
  return [bare, `${bare}/`, rel];
}

const SCRIPT = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
const lines = [];
let pageCount = 0;
let hashCount = 0;
for (const file of pages(OUT).sort()) {
  const html = readFileSync(file, "utf8");
  if (/\son[a-z]+\s*=\s*["']/i.test(html.replace(/<script[\s\S]*?<\/script>/g, ""))) {
    throw new Error(`${file} has an inline event handler; hashes can't allow it`);
  }
  const hashes = new Set();
  for (const [, body] of html.matchAll(SCRIPT)) {
    if (!body) continue;
    hashes.add(`'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`);
  }
  const csp = base.replace(
    /script-src ([^;]*)'unsafe-inline'/,
    (_, before) => `script-src ${before}${[...hashes].join(" ")}`,
  );
  const paths = routes(file);
  if (!paths.length) continue;
  pageCount++;
  hashCount += hashes.size;
  for (const p of paths) lines.push(p, `  Content-Security-Policy: ${csp}`, "");
}
writeFileSync(join(OUT, "_headers"), lines.join("\n"));
console.log(`CSP hashes: ${String(hashCount)} inline scripts on ${String(pageCount)} pages`);
