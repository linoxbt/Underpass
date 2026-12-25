#!/usr/bin/env node
// Deploy gate: hits the LIVE site (not a dev server). Asserts HTTP 200, the one sentence, and the
// headline number from evidence/claims.json. Writes the result to evidence/runs/, pass or fail.
//   node tests/deploy/live.mjs [base-url]
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const BASE = process.argv[2] ?? "https://underpass.linoxbt.tech";
const claims = JSON.parse(readFileSync(join(ROOT, "evidence/claims.json"), "utf8"));
const headline = claims.claims[claims.headline];
if (headline.value !== 0) throw new Error("the landing only words a headline of 0");

const results = [];
async function check(name, path, mustContain = [], mustNotContain = []) {
  const url = BASE + path;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
    const body = (await r.text()).replace(/<!-- -->/g, "");
    const missing = mustContain.filter((s) => !body.includes(s));
    const unexpected = mustNotContain.filter((s) => body.includes(s));
    const ok = r.status === 200 && missing.length === 0 && unexpected.length === 0;
    results.push({ name, url, status: r.status, ok, missing, unexpected });
  } catch (e) {
    results.push({ name, url, ok: false, error: e.message });
  }
}

await check("landing shows the one sentence and the headline number", "/", [
  claims.oneSentence,
  // How many of the addresses in between name the wallet.
  `${headline.value} / ${headline.unit.match(/of (\d+)/)[1]}`,
]);
// Without a wallet the menu lists only the pages anyone can use.
await check(
  "Keep page serves the app's menu, without the pages that need a wallet",
  "/app/keep",
  ["/app/send", "/app/trace", "/app/settings"].map((h) => `href="${h}"`),
  ["/app/dashboard", "/app/activity", "/app/exit"].map((h) => `href="${h}"`),
);
await check("trace page serves its two tools", "/app/trace", ["<span>Trace</span>", "Replay"]);
await check("docs load", "/docs/", ["<title>Underpass Docs</title>"]);

// The pool stats the landing reads: live numbers from the ASP snapshot, not a placeholder.
try {
  const url = BASE + "/api/pool/stats";
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const j = r.ok ? await r.json() : {};
  const ok =
    r.status === 200 && Number.isInteger(j.total) && j.total > 0 && Number.isInteger(j.month);
  results.push({ name: "pool stats answer with live counts", url, status: r.status, ok });
} catch (e) {
  results.push({ name: "pool stats answer with live counts", ok: false, error: e.message });
}

// The app is served with its content security policy, which pins where it may connect.
try {
  const url = BASE + "/app/keep";
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const csp = r.headers.get("content-security-policy") ?? "";
  // No source that allows any host: a bare * or a scheme alone such as https:.
  const src = (/connect-src([^;]*)/.exec(csp)?.[1] ?? "").trim().split(/\s+/);
  const ok =
    r.status === 200 && src.length > 1 && !src.some((x) => x === "*" || /^[a-z]+:$/.test(x));
  results.push({
    name: "app pages carry a CSP with a closed connect-src",
    url,
    status: r.status,
    ok,
  });
} catch (e) {
  results.push({
    name: "app pages carry a CSP with a closed connect-src",
    ok: false,
    error: e.message,
  });
}

// The payment Spend, a Pocket and Hold open with: ZEC into a one-time private account that a
// refund also goes to. Price-only, so nothing is opened. The relay once refused this form.
try {
  const url = BASE + "/api/1click/v0/quote";
  const account = `0x${randomBytes(20).toString("hex")}`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", origin: BASE },
    body: JSON.stringify({
      dry: true,
      swapType: "EXACT_INPUT",
      slippageTolerance: 100,
      originAsset: "nep141:zec.omft.near",
      depositType: "ORIGIN_CHAIN",
      destinationAsset: "nep141:zec.omft.near",
      amount: "2500000",
      refundTo: account,
      refundType: "CONFIDENTIAL_INTENTS",
      recipient: account,
      recipientType: "CONFIDENTIAL_INTENTS",
      deadline: new Date(Date.now() + 1_800_000).toISOString(),
      confidentiality: "advanced",
    }),
    signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => ({}));
  results.push({
    name: "the relay quotes a payment into a private account",
    url,
    status: r.status,
    ok: r.ok && !!j.quote?.amountOut,
    ...(j.message ? { error: j.message } : {}),
  });
} catch (e) {
  results.push({
    name: "the relay quotes a payment into a private account",
    ok: false,
    error: e.message,
  });
}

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
      ...gitState(),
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
    `${r.ok ? "PASS" : "FAIL"}  ${r.name}  (${r.status ?? r.error}${r.missing?.length ? `, missing: ${r.missing.join(" | ")}` : ""}${r.unexpected?.length ? `, unexpected: ${r.unexpected.join(" | ")}` : ""})`,
  );
console.log(`wrote ${out.slice(ROOT.length + 1)}`);
process.exit(pass ? 0 : 1);
