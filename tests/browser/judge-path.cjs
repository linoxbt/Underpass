// Browser gate: the judge path on the LIVE site, desktop and phone. No wallet, no key.
// Uses the Playwright that is installed on the machine: node tests/browser/judge-path.cjs [base-url]
// Writes the result to evidence/runs/, pass or fail.
const { chromium, devices } = require("playwright");
const fs = require("fs");
const path = require("path");

/** The commit this run tested, and whether the working tree had changes on top of it. */
function gitState() {
  try {
    const commit = require("child_process")
      .execSync("git rev-parse HEAD", { cwd: ROOT })
      .toString()
      .trim();
    const dirty =
      require("child_process")
        .execSync("git status --porcelain", { cwd: ROOT })
        .toString()
        .trim() !== "";
    return { commit, dirty };
  } catch {
    return { commit: null };
  }
}

const ROOT = path.join(__dirname, "../..");
const BASE = process.argv[2] || "https://underpass.linoxbt.tech";
const claims = JSON.parse(fs.readFileSync(path.join(ROOT, "evidence/claims.json"), "utf8"));
const headline = claims.claims[claims.headline];
const RECEIPT =
  "https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167";
const PAYOUT =
  "https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644";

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
    // A headline of 0 is written as "None of the 3 addresses in between is that wallet".
    if (headline.value !== 0) throw new Error("the landing only words a headline of 0");
    const outOf = headline.unit.match(/of (\d+)/)?.[1];
    await page
      .getByText(`None of the ${outOf} addresses in between is that wallet.`)
      .first()
      .waitFor({ state: "visible", timeout: 10000 });
  });
  await step("click 1: the landing page links the shielded Zcash payout", async () => {
    const out = await page.getByRole("link", { name: "shielded ZEC" }).first().getAttribute("href");
    if (out !== PAYOUT) throw new Error(`payout link is ${out}`);
  });
  await step("click 2: the landing page links the BNB Chain pool deposit", async () => {
    const href = await page
      .getByRole("link", { name: "0.02 BNB went in" })
      .first()
      .getAttribute("href");
    if (href !== RECEIPT) throw new Error(`deposit link is ${href}`);
  });
  await step("click 3: status page shows the live confidential-intents checks", async () => {
    await page.goto(BASE + "/app/status", { waitUntil: "domcontentloaded", timeout: 60000 });
    // A result of the live hourly checks, not just a heading: passing, or which are failing.
    await page
      .getByText(/Confidential intents: all checks passing|Some checks are failing/)
      .first()
      .waitFor({ state: "visible", timeout: 30000 });
  });
  await step("also: Find who paid names a payee but not the payer, from live data", async () => {
    await page.goto(BASE + "/replay", { waitUntil: "domcontentloaded", timeout: 60000 });
    const verdict = page.getByTestId("verdict");
    for (const [suspect, want] of [
      ["Test account 1", "In 1 of 3 payouts."],
      ["The payer's own BNB wallet", "In 0 of 3 payouts."],
    ]) {
      await page.getByRole("button", { name: suspect }).click();
      await verdict.getByText(want).waitFor({ state: "visible", timeout: 30000 });
    }
  });
  await step(
    "click 4: trace page finds no public link from the wallet to the payout, from live data",
    async () => {
      await page.goto(BASE + "/app/trace", { waitUntil: "domcontentloaded", timeout: 60000 });
      const verdict = page.getByTestId("trace-verdict");
      await verdict.waitFor({ state: "visible", timeout: 180000 });
      const text = await verdict.innerText();
      if (!/does not connect/.test(text)) throw new Error(`verdict: ${text}`);
      // The page computes the crowd itself; it must match the VERIFIED claims.
      for (const k of ["bridge_out_candidates", "bridge_out_same_size"]) {
        const v = String(claims.claims[k].value);
        await page
          .getByTestId("trace-result")
          .getByText(v, { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: 10000 });
      }
    },
  );
  await step(
    "also: bridge page shows a live BNB to shielded ZEC rate without a wallet",
    async () => {
      await page.goto(BASE + "/app/keep", { waitUntil: "domcontentloaded", timeout: 60000 });
      await page
        .getByText(/shielded/i)
        .first()
        .waitFor({ state: "visible", timeout: 30000 });
      // The amount and its "ZEC" unit are separate elements; "Live rate" appears only
      // once a signed 1Click quote has arrived and been checked.
      await page.getByText("Live rate").first().waitFor({ state: "visible", timeout: 60000 });
      const zec = (await page.locator("span.font-display.text-4xl").allInnerTexts()).join(" ");
      const amount = zec.match(/\d+\.\d+/)?.[0];
      if (!amount || Number(amount) <= 0)
        throw new Error(`no ZEC amount next to the live rate: ${zec}`);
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
    ...gitState(),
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
