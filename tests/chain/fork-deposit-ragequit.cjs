// Chain gate: the real deposit and ragequit transactions, on a local BNB Chain mainnet fork.
// Drives the PRODUCTION site in Chromium with a fresh key injected as the wallet. Every BNB Chain RPC
// call the page makes goes to the fork; 1Click, the ASP, the relayer and the circuits are the real
// services. Records tx hashes and balances before and after in evidence/runs/, pass or fail.
//
//   anvil --fork-url https://bsc-rpc.publicnode.com --port 8545 &
//   node tests/chain/fork-deposit-ragequit.cjs
//
// It needs a 1Click quote to start the bridge, so it cannot pass while 1Click is not quoting.
const path = require("path");
const os = require("os");
const fs = require("fs");
const ROOT = path.join(__dirname, "../..");
const { chromium } = require("playwright");
const fromWeb = (m) => require(require.resolve(m, { paths: [path.join(ROOT, "apps/web")] }));
const { createWalletClient, createPublicClient, http, parseEther, formatEther } = fromWeb("viem");
const { privateKeyToAccount, generatePrivateKey } = fromWeb("viem/accounts");

const SITE = process.env.SITE || "https://underpass.linoxbt.tech";
const FORK = process.env.FORK || "http://127.0.0.1:8545";
const RPC_HOSTS = new Set([
  "bsc-rpc.publicnode.com",
  "bsc-dataseed.bnbchain.org",
  "bsc.drpc.org",
  "1rpc.io",
]);
const UA = JSON.parse(
  fs.readFileSync(path.join(ROOT, "packages/core/src/fixtures/zcash-keys-ua-pair.json"), "utf8"),
).shieldedOnly;
const chain = {
  id: 56,
  name: "BSC fork",
  nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
  rpcUrls: { default: { http: [FORK] } },
};
const pub = createPublicClient({ chain, transport: http(FORK) });
const account = privateKeyToAccount(generatePrivateKey()); // fresh every run; fork money only
const wallet = createWalletClient({ account, chain, transport: http(FORK) });
const rpc = (method, params = []) =>
  fetch(FORK, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }).then((r) => r.json());
const lines = [];
const log = (...a) => {
  const l = new Date().toISOString().slice(11, 19) + " " + a.join(" ");
  lines.push(l);
  console.log(l);
};
const txs = [];
const record = {
  run: "tests/chain/fork-deposit-ragequit.cjs",
  at: new Date().toISOString(),
  site: SITE,
  chainId: 56,
  fork: true,
  wallet: account.address,
};

async function walletRequest(method, params) {
  switch (method) {
    case "eth_requestAccounts":
    case "eth_accounts":
      return [account.address];
    case "eth_chainId":
      return "0x38";
    case "net_version":
      return "56";
    case "wallet_switchEthereumChain":
    case "wallet_addEthereumChain":
      return null;
    case "wallet_requestPermissions":
      return [{ parentCapability: "eth_accounts" }];
    case "wallet_getPermissions":
      return [{ parentCapability: "eth_accounts" }];
    case "personal_sign":
      log("wallet: personal_sign");
      return account.signMessage({ message: { raw: params[0] } });
    case "eth_signTypedData_v4": {
      log("wallet: signTypedData", JSON.parse(params[1]).primaryType);
      const d = JSON.parse(params[1]);
      const { EIP712Domain, ...types } = d.types;
      return account.signTypedData({
        domain: d.domain,
        types,
        primaryType: d.primaryType,
        message: d.message,
      });
    }
    case "eth_sendTransaction": {
      const t = params[0];
      const hash = await wallet.sendTransaction({
        to: t.to,
        data: t.data,
        value: t.value ? BigInt(t.value) : 0n,
        ...(t.gas ? { gas: BigInt(t.gas) } : {}),
      });
      log(
        "wallet: sent tx",
        hash,
        "to",
        t.to,
        "value",
        t.value ? formatEther(BigInt(t.value)) : "0",
      );
      txs.push(hash);
      return hash;
    }
    default: {
      const r = await rpc(method, params ?? []);
      if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
      return r.result;
    }
  }
}

(async () => {
  record.forkBlock = parseInt((await rpc("eth_blockNumber")).result, 16);
  await rpc("anvil_setBalance", [account.address, "0x" + parseEther("1").toString(16)]);
  const bnb0 = await pub.getBalance({ address: account.address });
  record.before = { walletBnb: formatEther(bnb0) };
  log("test wallet", account.address, "BNB", formatEther(bnb0));

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await context.route("**/*", async (route) => {
    const req = route.request();
    let host;
    try {
      host = new URL(req.url()).host;
    } catch {
      return route.continue();
    }
    // The ASP's snapshot is taken at a newer mainnet block than the fork's own blocks, so the app
    // would seed its tree past them and never read the fork's deposit. Pin it to the fork block:
    // the app then reads every later block, the fork's included, from the fork.
    if (host === "api-v2.0xbow.io" && req.url().includes("/public/event-snapshot")) {
      const res = await route.fetch();
      if (res.status() !== 200) return route.fulfill({ response: res });
      const snap = await res.json();
      snap.snapshotBlockNumber = String(record.forkBlock);
      return route.fulfill({
        response: res,
        headers: { ...res.headers(), etag: `"fork-${String(record.forkBlock)}"` },
        body: JSON.stringify(snap),
      });
    }
    if (!RPC_HOSTS.has(host) || req.method() !== "POST") return route.continue();
    const body = req.postData();
    const res = await fetch(FORK, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    if (process.env.TRACE && /eth_getLogs|eth_blockNumber|eth_getBlockByNumber/.test(body)) {
      const out = await res.clone().text();
      const calls = [].concat(JSON.parse(body));
      const outs = [].concat(JSON.parse(out));
      calls.forEach((c, i) => {
        const o = outs.find((x) => x.id === c.id) ?? outs[i];
        if (c.method === "eth_getLogs") {
          const f = c.params[0];
          log(
            "getLogs",
            host,
            (f.address ?? "").toString().slice(0, 10),
            parseInt(f.fromBlock, 16),
            "→",
            parseInt(f.toBlock, 16),
            "topics",
            JSON.stringify(f.topics ?? []).slice(0, 40),
            "→",
            o?.error ? "ERR " + o.error.message : o?.result?.length,
          );
        } else if (c.method !== "eth_blockNumber")
          log(
            c.method,
            JSON.stringify(c.params).slice(0, 60),
            "→",
            JSON.stringify(o?.result?.number ?? o?.result ?? o?.error).slice(0, 40),
          );
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: await res.text(),
    });
  });
  await context.exposeBinding("__walletRequest", (_src, method, params) =>
    walletRequest(method, params).catch((e) => ({ __error: e.message })),
  );
  await context.addInitScript((addr) => {
    const listeners = {};
    const provider = {
      isMetaMask: true,
      request: async ({ method, params }) => {
        const r = await window.__walletRequest(method, params);
        if (r && typeof r === "object" && r.__error) throw new Error(r.__error);
        return r;
      },
      on: (e, f) => {
        (listeners[e] ??= []).push(f);
        return provider;
      },
      removeListener: () => provider,
      selectedAddress: addr,
      chainId: "0x38",
    };
    window.ethereum = provider;
    const announce = () =>
      window.dispatchEvent(
        new CustomEvent("eip6963:announceProvider", {
          detail: Object.freeze({
            info: {
              uuid: "6a7c1f2e-1e1e-4c4c-9a9a-123456789abc",
              name: "E2E Wallet",
              icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>",
              rdns: "test.e2e.wallet",
            },
            provider,
          }),
        }),
      );
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  }, account.address);

  const page = await context.newPage();
  page.on("console", (m) => {
    const t = m.text();
    if (
      m.type() === "error" &&
      !/walletconnect|web3modal|ERR_TUNNEL|Failed to load resource/i.test(t)
    )
      log("console:", t.slice(0, 300));
  });
  page.on("pageerror", (e) => log("pageerror:", e.message.slice(0, 300)));
  const shot = (n) => page.screenshot({ path: path.join(os.tmpdir(), `underpass-fork-${n}.png`) });
  const mainText = async () => (await page.locator("main").innerText()).replace(/\s+/g, " ");
  const btn = () => page.locator("main button.btn-primary").first();
  // On a waiting transfer: opens the choice to stop and take the money out.
  const stopButton = () => page.locator("main").getByRole("button", { name: /^Withdraw$/ });
  const waitBtn = async (re, ms = 120000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const l = (
        await btn()
          .innerText()
          .catch(() => "")
      ).trim();
      if (re.test(l)) return l;
      await page.waitForTimeout(1000);
    }
    throw new Error(
      `button never matched ${re}; last: ${(
        await btn()
          .innerText()
          .catch(() => "?")
      ).trim()} | ${(await mainText()).slice(0, 400)}`,
    );
  };

  await page.goto(`${SITE}/app/keep`, { waitUntil: "networkidle", timeout: 120000 });
  log("loaded; button:", await btn().innerText());
  if (/Connect BNB/.test(await btn().innerText())) {
    await btn().click();
    await page.waitForTimeout(1500);
    await page
      .getByRole("button", { name: /E2E Wallet|Browser Wallet|Injected/i })
      .first()
      .click();
  }
  await waitBtn(/Unlock|Enter|Next|Keep|Minimum|Not enough/, 60000);
  log("connected; button:", await btn().innerText());
  if (/Unlock/.test(await btn().innerText())) {
    await btn().click();
  }
  await waitBtn(/^(Enter|Next|Keep|Minimum|Not enough|One moment|Open pool)/, 180000);
  if (/Open pool/.test(await btn().innerText())) {
    await btn().click();
    await waitBtn(/^(Enter|Next|Keep|Minimum|Not enough|One moment)/, 180000);
  }
  log("unlocked; button:", await btn().innerText());
  await shot("1-unlocked");

  const amt = page.locator("main input").first();
  await amt.fill("0.02");
  if (/^Next$/.test(await waitBtn(/^(Next|Keep)$/, 90000))) await btn().click();
  await page.getByLabel("Address").first().fill(UA);
  const ready = await waitBtn(/^Keep$|Not enough|Minimum|No rate/, 90000);
  log("form ready:", ready, "|", (await mainText()).match(/Relayer fee.*?Swap \S+ \S+/)?.[0]);
  await shot("2-form");
  if (!/^Keep$/.test(ready)) throw new Error("cannot start Keep: " + ready);
  await btn().click();
  log("bridge clicked; proving and depositing…");

  // Wait for the deposit to land and the transfer to reach ASP review.
  const t0 = Date.now();
  let txt = "";
  while (Date.now() - t0 < 600000) {
    txt = await mainText();
    if (/Checking/.test(txt) && (await stopButton().count())) break;
    if (/error|failed|declined/i.test(txt) && !/Relayer fee/.test(txt))
      log("note:", txt.slice(0, 300));
    await page.waitForTimeout(3000);
  }
  log("after deposit:", txt.slice(0, 600));
  await shot("3-deposited");
  if (!(await stopButton().count())) throw new Error("deposit did not reach ASP review");

  const proof = txt.match(/On-chain proof.*?(?=Details|New transfer)/)?.[0];
  log("proof links on card:", proof ?? "(none)");

  // Take it back: public ragequit to the depositing wallet.
  await stopButton().click();
  await page.waitForTimeout(1500);
  await shot("4-stop-open");
  log("stop panel:", (await mainText()).match(/Withdraw.*?(?=Activity)/)?.[0]?.slice(0, 500));
  const back = page
    .getByRole("button", { name: /back to|Back to|wallet you deposited|Take it back|Ragequit/i })
    .first();
  if (await back.count()) await back.click().catch(() => {});
  await page.waitForTimeout(800);
  const go = page
    .getByRole("button", { name: /^(Withdraw|Confirm|Take it back|Ragequit|Return)/ })
    .last();
  log("confirm button:", await go.innerText().catch(() => "?"));
  const t1 = Date.now();
  let tries = 0;
  for (;;) {
    tries++;
    log(`ragequit attempt ${tries} at +${Math.round((Date.now() - t1) / 1000)}s`);
    await go.click();
    let settled = false;
    const tA = Date.now();
    while (Date.now() - tA < 240000) {
      txt = await mainText();
      if (!/Withdraw BNB|Withdraw USDT|Keep waiting/.test(txt)) {
        settled = true;
        break;
      }
      const err = txt.match(/(Failed[^.]*|The ragequit[^.]*|error[^.]*)\./i)?.[0];
      if (err) {
        log("ragequit error:", err.slice(0, 220));
        break;
      }
      await page.waitForTimeout(2000);
    }
    if (settled || tries >= 5) break;
    await page.waitForTimeout(20000);
  }
  log("after ragequit:", txt.slice(0, 500));
  await shot("5-ragequit");

  const bnb1 = await pub.getBalance({ address: account.address });
  record.after = { walletBnb: formatEther(bnb1) };
  record.txs = [];
  for (const h of txs) {
    const r = await pub.getTransactionReceipt({ hash: h });
    record.txs.push({ hash: h, status: r.status, to: r.to, gasUsed: r.gasUsed.toString() });
    log("tx", h, r.status, "to", r.to);
  }
  const ok =
    record.txs.length >= 2 &&
    record.txs.every((t) => t.status === "success") &&
    bnb0 - bnb1 < parseEther("0.005");
  record.result = ok ? "PASS" : "FAIL";
  record.why = ok
    ? "Deposit and ragequit both succeeded; the wallet got its 0.02 BNB back less gas."
    : "See log.";
  await browser.close();
  finish();
})().catch((e) => {
  record.result = "FAIL";
  record.why = e.message.split("\n")[0];
  log("FAILED:", e.message.slice(0, 300));
  finish();
});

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

function finish() {
  Object.assign(record, gitState());
  record.log = lines;
  const out = path.join(
    ROOT,
    `evidence/runs/${record.at.replace(/[:.]/g, "-")}-chain-fork-${record.result}.json`,
  );
  fs.writeFileSync(out, JSON.stringify(record, null, 2) + "\n");
  console.log("wrote", path.relative(ROOT, out));
  process.exit(record.result === "PASS" ? 0 : 1);
}
