// Writes apps/web/out/_headers with the site's Content-Security-Policy. Every exported page
// gets it with 'unsafe-inline' in script-src replaced by the SHA-256 hashes of that page's own
// inline scripts (Next's bootstrap, VitePress's theme script), so an injected inline script
// has no matching hash and doesn't run. Everything else (the 404 pages, assets) gets BASE
// with the 404 pages' own hashes in place of 'unsafe-inline'. Netlify sends only the most
// specific matching rule, so a page's own policy replaces the catch-all.
// It lives here, not in netlify.toml, because netlify.toml's headers win over _headers.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const OUT = "apps/web/out";
/**
 * Scripts only from this site; the prover needs WebAssembly ('wasm-unsafe-eval') but never
 * eval. connect-src lists every host the app talks to: the BSC RPCs, the ASP and relayer, the
 * circuit fallbacks, NEAR's RPC and the wallet SDKs. 1Click goes through /api/1click on this
 * site. A build with a custom NEXT_PUBLIC_BSC_*_RPC_URL must add that host here. The testnet
 * RPCs are listed only in a testnet build (NEXT_PUBLIC_NETWORK=testnet; core's default).
 */
const TESTNET = (process.env.NEXT_PUBLIC_NETWORK?.trim() || "testnet") === "testnet";
const TESTNET_RPCS = TESTNET
  ? " https://bsc-testnet-rpc.publicnode.com https://data-seed-prebsc-1-s1.bnbchain.org:8545"
  : "";
const BASE = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  `connect-src 'self' https://bsc-rpc.publicnode.com https://bsc-dataseed.bnbchain.org https://bsc.drpc.org${TESTNET_RPCS} https://api-v2.0xbow.io https://api.blockchair.com https://relayer-v2-prod-149184580131.us-east1.run.app https://gateway.pinata.cloud https://ipfs.filebase.io https://rpc.mainnet.near.org https://archival-rpc.mainnet.near.org https://*.walletconnect.org https://*.walletconnect.com wss://relay.walletconnect.org wss://relay.walletconnect.com https://api.web3modal.org https://metamask-sdk.api.cx.metamask.io wss://metamask-sdk.api.cx.metamask.io`,
  // Underpass loads no remote images; WalletConnect's wallet list loads its icons from these.
  "img-src 'self' data: blob: https://api.web3modal.org https://*.walletconnect.com https://*.walletconnect.org",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "frame-src https://verify.walletconnect.com https://verify.walletconnect.org https://secure.walletconnect.org",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join("; ");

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

function inlineHashes(html) {
  const hashes = new Set();
  for (const [, body] of html.matchAll(SCRIPT)) {
    if (!body) continue;
    hashes.add(`'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`);
  }
  return hashes;
}

const withHashes = (hashes) =>
  BASE.replace(
    /script-src ([^;]*)'unsafe-inline'/,
    (_, before) => `script-src ${before}${[...hashes].join(" ")}`,
  );

// The catch-all serves the 404 pages, so it allows exactly their inline scripts.
const notFound = new Set();
for (const file of pages(OUT)) {
  if (routes(file).length) continue;
  for (const h of inlineHashes(readFileSync(file, "utf8"))) notFound.add(h);
}
const lines = ["/*", `  Content-Security-Policy: ${withHashes(notFound)}`, ""];
let pageCount = 0;
let hashCount = 0;
for (const file of pages(OUT).sort()) {
  const html = readFileSync(file, "utf8");
  if (/\son[a-z]+\s*=\s*["']/i.test(html.replace(/<script[\s\S]*?<\/script>/g, ""))) {
    throw new Error(`${file} has an inline event handler; hashes can't allow it`);
  }
  const hashes = inlineHashes(html);
  const csp = withHashes(hashes);
  const paths = routes(file);
  if (!paths.length) continue;
  pageCount++;
  hashCount += hashes.size;
  for (const p of paths) lines.push(p, `  Content-Security-Policy: ${csp}`, "");
}
writeFileSync(join(OUT, "_headers"), lines.join("\n"));
console.log(`CSP hashes: ${String(hashCount)} inline scripts on ${String(pageCount)} pages`);
