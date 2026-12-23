// Browser gate: the judge path on the LIVE site, desktop and phone. No wallet, no key.
// Uses the Playwright that is installed on the machine: node tests/browser/judge-path.cjs [base-url]
// Writes the result to evidence/runs/, pass or fail.
const { chromium, devices } = require("playwright");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "../..");
const BASE = process.argv[2] || "https://underpass.linoxbt.tech";
const claims = JSON.parse(fs.readFileSync(path.join(ROOT, "evidence/claims.json"), "utf8"));
const headline = claims.claims[claims.headline];
const RECEIPT =
  "https://bscscan.com/tx/0xbec85837c5ff06f4525b6e53ca98db7df14cc74a413b0ad6c0c7aaced43d4334";

const VIEWPORTS = [
  ["desktop", { viewport: { width: 1280, height: 800 } }],
  ["phone", devices["iPhone 13"]],
];

async function steps(page) {
  const out = [];
  const step = async (name, fn) => {
    try {
      await fn();
      out.push({ name, ok: true });
    } catch (e) {
      out.push({ name, ok: false, error: e.message.split("\n")[0] });
    }
  };
  await step("landing: one sentence and headline number visible", async () => {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.getByText(claims.oneSentence).first().waitFor({ state: "visible", timeout: 20000 });
    await page
      .getByText(String(headline.value), { exact: true })
      .first()
      .waitFor({ state: "visible", timeout: 10000 });
  });
  await step("click 1: the receipt link points at the mainnet deposit", async () => {
    const href = await page
      .getByRole("link", { name: "a 0.02 BNB test deposit" })
      .first()
      .getAttribute("href");
    if (href !== RECEIPT) throw new Error(`receipt link is ${href}`);
  });
  await step("click 2: status page shows the live confidential-intents checks", async () => {
    await page.goto(BASE + "/app/status", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page
      .getByText(/confidential/i)
      .first()
      .waitFor({ state: "visible", timeout: 30000 });
  });
  await step(
    "click 3: bridge page shows a live BNB to shielded ZEC rate without a wallet",
    async () => {
      await page.goto(BASE + "/app/bridge", { waitUntil: "domcontentloaded", timeout: 60000 });
      await page
        .getByText(/shielded/i)
        .first()
        .waitFor({ state: "visible", timeout: 30000 });
      await page
        .getByText(/\d\.\d+ ZEC/)
        .first()
        .waitFor({ state: "visible", timeout: 60000 });
    },
  );
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const results = [];
  for (const [name, opts] of VIEWPORTS) {
    const context = await browser.newContext(opts);
    const page = await context.newPage();
    const s = await steps(page);
    const shot = `/tmp/judge-path-${name}.png`;
    await page.screenshot({ path: shot }).catch(() => {});
    results.push({ viewport: name, steps: s });
    await context.close();
  }
  await browser.close();
  const all = results.flatMap((r) => r.steps);
  const pass = all.every((s) => s.ok);
  const at = new Date().toISOString();
  const out = path.join(
    ROOT,
    `evidence/runs/${at.replace(/[:.]/g, "-")}-browser-${pass ? "PASS" : "FAIL"}.json`,
  );
  const record = {
    run: "tests/browser/judge-path.cjs",
    at,
    base: BASE,
    result: pass ? "PASS" : "FAIL",
    passed: all.filter((s) => s.ok).length,
    total: all.length,
    results,
  };
  fs.writeFileSync(out, JSON.stringify(record, null, 2) + "\n");
  for (const r of results)
    for (const s of r.steps)
      console.log(
        `${s.ok ? "PASS" : "FAIL"}  [${r.viewport}] ${s.name}${s.error ? "  — " + s.error : ""}`,
      );
  console.log(`${record.passed}/${record.total} passed; wrote ${path.relative(ROOT, out)}`);
  process.exit(pass ? 0 : 1);
})();
