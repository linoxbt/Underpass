#!/usr/bin/env node
// Rechecks evidence/ from scratch against public data. No wallet, no API key, no dependencies.
//
//   pnpm verify             every check, including BNB Chain RPC, the 0xbow ASP snapshot and the live site
//   pnpm verify --offline   only the checks that need no network (files, hashes, recorded values)
//
// Exits 1 if any VERIFIED claim no longer matches. UNVERIFIED claims are listed and skipped.
import { createHash } from "node:crypto";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  NETWORK_CHECKS,
  ALL_END,
  ALL_START,
  LIMITS_END,
  LIMITS_START,
  current,
  render,
  renderAll,
  renderUnverified,
} from "./readme-proof.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OFFLINE = process.argv.includes("--offline");
// Keyless BNB Chain RPCs, tried in order. The first serves old receipts; publicnode refuses
// them ("archive requests require a personal token") and stays only as a fallback for new ones.
const BSC_RPCS = [
  "https://bsc-dataseed.bnbchain.org",
  "https://bsc.drpc.org",
  "https://bsc-rpc.publicnode.com",
];
const claims = JSON.parse(readFileSync(join(ROOT, "evidence/claims.json"), "utf8"));

const readJson = (f) => JSON.parse(readFileSync(join(ROOT, f), "utf8"));
const at = (obj, path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
const lc = (x) => (typeof x === "string" ? x.toLowerCase() : x);

// Public RPCs answer bursts with HTML or rate-limit errors, so at most two calls run at once
// and each URL gets three tries with a growing pause.
const RPC_PARALLEL = 2;
let rpcBusy = 0;
const rpcWaiting = [];
async function rpcSlot(fn) {
  if (rpcBusy >= RPC_PARALLEL) await new Promise((r) => rpcWaiting.push(r));
  rpcBusy++;
  try {
    return await fn();
  } finally {
    rpcBusy--;
    rpcWaiting.shift()?.();
  }
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Free explorer APIs (NearBlocks, Blockchair) answer 429 when called quickly: one call at a
// time, and a 429 or 5xx is retried after a pause.
let politeChain = Promise.resolve();
function politeFetch(url) {
  const run = politeChain.then(async () => {
    let r;
    for (let attempt = 0; attempt < 5; attempt++) {
      r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (r.status !== 429 && r.status < 500) return r;
      await pause(3000 * (attempt + 1));
    }
    return r;
  });
  politeChain = run.catch(() => {});
  return run;
}

async function bsc(method, params) {
  return rpcSlot(async () => {
    let last;
    for (const url of BSC_RPCS) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await fetch(url, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
            signal: AbortSignal.timeout(20000),
          });
          const j = await r.json();
          if (j.error) throw new Error(j.error.message);
          return j.result;
        } catch (e) {
          last = e;
          await pause(800 * (attempt + 1));
        }
      }
    }
    throw new Error(`BNB Chain RPC failed: ${last?.message}`);
  });
}

/** A 1Click swap's status from 1Click's public endpoint: no key, nothing Underpass runs. */
async function oneClickStatus(depositAddress) {
  const r = await fetch(
    `https://1click.chaindefuser.com/v0/status?depositAddress=${encodeURIComponent(depositAddress)}`,
    { signal: AbortSignal.timeout(30000) },
  );
  if (!r.ok) throw new Error(`1Click status HTTP ${r.status}`);
  return r.json();
}

let snapshot;
async function aspSnapshot(url) {
  snapshot ??= await fetch(url, { signal: AbortSignal.timeout(300000) }).then((r) => {
    if (!r.ok) throw new Error(`ASP snapshot HTTP ${r.status}`);
    return r.json();
  });
  return snapshot;
}

// The deposits a ragequit has exited, by output commitment. The same pairing as
// publiclyExitedDeposits in packages/core/src/exits.ts (this script runs without a build): a
// ragequit of the deposit's own note has its commitment; one of a changed note is paired with
// its sender's closest earlier unmatched deposit of the same asset that holds at least as much.
function exitedDeposits(s, beforeBlock = Infinity) {
  const byC = new Set(s.deposits.map((d) => d.outputCommitment));
  const out = new Set();
  const rest = [];
  // Only exits before the claim's cutoff, so a later ragequit doesn't change a recorded count.
  const exits = (s.ragequits ?? []).filter((e) => Number(e.blockNumber) < beforeBlock);
  for (const e of exits) byC.has(e.commitment) ? out.add(e.commitment) : rest.push(e);
  rest.sort((a, b) => Number(a.blockNumber) - Number(b.blockNumber));
  for (const e of rest) {
    const left = BigInt(e.withdrawnValue);
    let best;
    for (const d of s.deposits) {
      if (out.has(d.outputCommitment)) continue;
      if (lc(d.depositAddress) !== lc(e.ragequitter) || lc(d.asset) !== lc(e.asset)) continue;
      if (Number(d.blockNumber) >= Number(e.blockNumber) || BigInt(d.depositedValue) < left)
        continue;
      if (!best || BigInt(d.depositedValue) < BigInt(best.depositedValue)) best = d;
    }
    if (best) out.add(best.outputCommitment);
  }
  return out;
}

// Each check returns the value it observed; the runner compares it with claim.value.
const CHECKS = {
  // A recorded file field equals the claim's value.
  json: async (c) => at(readJson(c.file), c.check.path),
  // A file's sha256 equals the recorded hash (the frozen set has not been edited).
  sha256: async (c) =>
    createHash("sha256")
      .update(readFileSync(join(ROOT, c.check.target)))
      .digest("hex"),
  // A BNB Chain transaction: success, and the recorded from / to / value / block.
  "bsc-tx": async (c) => {
    const rec = readJson(c.file);
    const [tx, rc] = await Promise.all([
      bsc("eth_getTransactionByHash", [rec.hash]),
      bsc("eth_getTransactionReceipt", [rec.hash]),
    ]);
    if (!tx || !rc) throw new Error(`transaction ${rec.hash} not found`);
    const got = {
      status: rc.status === "0x1" ? "success" : "reverted",
      from: lc(tx.from),
      to: lc(tx.to),
      valueWei: BigInt(tx.value).toString(),
      block: parseInt(rc.blockNumber, 16),
    };
    for (const k of Object.keys(got)) {
      if (String(got[k]) !== String(lc(rec[k])))
        throw new Error(`${k}: chain says ${got[k]}, file says ${rec[k]}`);
    }
    return at(got, c.check.field);
  },
  // How many wallets could have paid this swap? A direct send has one: the transaction's own sender,
  // a plain wallet (no contract code). Returns 1 when that holds.
  "direct-sender": async (c) => {
    const rec = readJson(c.file);
    const tx = await bsc("eth_getTransactionByHash", [rec.hash]);
    const code = await bsc("eth_getCode", [tx.from, "latest"]);
    if (code !== "0x") throw new Error(`${tx.from} is a contract, not a wallet`);
    if (lc(tx.to) !== lc(rec.to) || BigInt(tx.value) === 0n)
      throw new Error("not a direct value transfer to the deposit address");
    return 1;
  },
  // Native BNB deposits in the Privacy Pools v2 pool before a given block, from the public ASP snapshot.
  "pool-crowd": async (c) => {
    const f = readJson(c.check.frozen);
    const s = await aspSnapshot(f.pool.aspSnapshot);
    if (s.hasMore) throw new Error("ASP snapshot is paged; this check needs every page");
    const native = s.deposits.filter((d) => lc(d.asset) === f.pool.nativeAsset);
    const mine = native.find((d) => lc(d.txHash) === lc(c.check.tx));
    if (!mine) throw new Error(`deposit ${c.check.tx} is not in the ASP snapshot`);
    return native.filter((d) => Number(d.blockNumber) < Number(mine.blockNumber)).length;
  },
  // Native BNB deposits that entered the pool strictly between two recorded transactions' blocks.
  "pool-between": async (c) => {
    const [a, b] = [readJson(c.check.after), readJson(c.check.before)];
    const s = await aspSnapshot(a.pool.aspSnapshot);
    if (s.hasMore) throw new Error("ASP snapshot is paged; this check needs every page");
    return s.deposits.filter(
      (d) =>
        lc(d.asset) === a.pool.nativeAsset &&
        Number(d.blockNumber) > a.block &&
        Number(d.blockNumber) < b.block,
    ).length;
  },
  // Native BNB deposits made before a withdrawal that hold at least what it drew from its note,
  // optionally only those of one exact size. The withdrawal itself must be in the snapshot with
  // the recorded amounts.
  "pool-candidates": async (c) => {
    const pool = readJson(c.check.poolFrom).pool;
    const w = readJson(c.file);
    const s = await aspSnapshot(pool.aspSnapshot);
    if (s.hasMore) throw new Error("ASP snapshot is paged; this check needs every page");
    const t = s.transacts.find((x) => lc(x.txHash) === lc(w.hash));
    if (!t) throw new Error(`withdrawal ${w.hash} is not in the ASP snapshot`);
    if (t.withdrawnValue !== w.withdrawnValueWei || t.relayFee !== w.relayFeeWei)
      throw new Error(`amounts: snapshot says ${t.withdrawnValue} + ${t.relayFee}`);
    const drawn = BigInt(t.withdrawnValue);
    // With leaveOutExits, deposits a ragequit has named don't count: they left in public, so
    // they can't have funded this withdrawal. countExited returns how many were left out.
    const exited =
      c.check.leaveOutExits || c.check.countExited
        ? exitedDeposits(s, c.check.exitsBefore ?? Infinity)
        : new Set();
    const earlier = s.deposits.filter(
      (d) => lc(d.asset) === pool.nativeAsset && Number(d.blockNumber) < w.block,
    );
    if (c.check.countExited) return earlier.filter((d) => exited.has(d.outputCommitment)).length;
    return earlier.filter(
      (d) =>
        !exited.has(d.outputCommitment) &&
        (c.check.exactWei
          ? d.depositedValue === c.check.exactWei
          : BigInt(d.depositedValue) >= drawn),
    ).length;
  },
  // Native BNB deposits whose block time falls in [from, to), from the ASP snapshot: the pool's
  // real deposit rate over a fixed, past window.
  "pool-window": async (c) => {
    const pool = readJson(c.file).pool;
    const s = await aspSnapshot(pool.aspSnapshot);
    if (s.hasMore) throw new Error("ASP snapshot is paged; this check needs every page");
    const [from, to] = [Date.parse(c.check.from), Date.parse(c.check.to)];
    return s.deposits.filter((d) => {
      const t = Date.parse(d.blockTimestamp);
      return lc(d.asset) === pool.nativeAsset && t >= from && t < to;
    }).length;
  },
  // A NEAR Intents 1Click swap, from 1Click's own public status endpoint (no key, not through
  // Underpass). It must have succeeded and paid the recorded Zcash transaction. Returns the asked field: what 1Click delivered, or the quote's confidentiality.
  "oneclick-status": async (c) => {
    const rec = readJson(c.file);
    const st = await oneClickStatus(rec.oneClick.depositAddress);
    if (st.status !== "SUCCESS") throw new Error(`1Click status is ${st.status}`);
    const paid = (st.swapDetails?.destinationChainTxHashes ?? []).map((h) => h.hash);
    if (!paid.includes(rec.oneClick.zcashTx))
      throw new Error(`1Click paid ${paid.join(", ") || "nothing"}, not ${rec.oneClick.zcashTx}`);
    return at(st, c.check.field);
  },
  // A ZEC deposit into 1Click (a Pocket or a bridge in): 1Click reports SUCCESS and names the
  // recorded Zcash transaction as the deposit it took.
  "oneclick-deposit": async (c) => {
    const rec = readJson(c.file);
    const st = await oneClickStatus(rec.oneClick.depositAddress);
    if (st.status !== "SUCCESS") throw new Error(`1Click status is ${st.status}`);
    // A swap paid in from Zcash names the Zcash payment it took; one paid out to Zcash, the payout.
    const side = rec.oneClick.zcashTx ? "originChainTxHashes" : "destinationChainTxHashes";
    const want = rec.oneClick.zcashTx ?? rec.oneClick.payoutTx;
    const seen = (st.swapDetails?.[side] ?? []).map((h) => h.hash);
    if (!seen.includes(want))
      throw new Error(`1Click lists ${seen.join(", ") || "nothing"}, not ${want}`);
    return at(st, c.check.field);
  },
  // A swap paid in from BNB Chain: 1Click reports SUCCESS and names the recorded BNB Chain
  // transaction as the deposit it took. Returns the asked field.
  "oneclick-paid-in": async (c) => {
    const rec = readJson(c.file);
    const st = await oneClickStatus(rec.oneClick.depositAddress);
    if (st.status !== "SUCCESS") throw new Error(`1Click status is ${st.status}`);
    const seen = (st.swapDetails?.originChainTxHashes ?? []).map((h) => lc(h.hash));
    if (!seen.includes(lc(rec.oneClick.bscTx)))
      throw new Error(`1Click lists ${seen.join(", ") || "nothing"}, not ${rec.oneClick.bscTx}`);
    return at(st, c.check.field);
  },
  // Token payouts on BNB Chain: each recorded transaction succeeded and moved exactly the recorded
  // amount of the token to the recorded payee. Returns the amounts, in order.
  "bep20-transfers": async (c) => {
    const rec = readJson(c.file);
    const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
    const out = [];
    for (const p of rec.payouts) {
      const rc = await bsc("eth_getTransactionReceipt", [p.hash]);
      if (!rc || rc.status !== "0x1") throw new Error(`${p.hash} did not succeed`);
      if (parseInt(rc.blockNumber, 16) !== p.block)
        throw new Error(
          `${p.hash} block: chain says ${parseInt(rc.blockNumber, 16)}, file says ${p.block}`,
        );
      const hit = rc.logs.find(
        (l) =>
          lc(l.address) === lc(rec.token) &&
          l.topics[0] === TRANSFER &&
          lc("0x" + l.topics[2].slice(26)) === lc(p.to) &&
          BigInt(l.data).toString() === p.amountWei,
      );
      if (!hit) throw new Error(`${p.hash} has no transfer of ${p.amountWei} to ${p.to}`);
      out.push((Number(BigInt(p.amountWei) / 10n ** 16n) / 100).toFixed(2));
    }
    return out.join(", ");
  },
  // Whole minutes between a Zcash payment (Blockchair's time) and the first payout's BNB Chain block.
  // The claim can name its own pair: check.zcashTx and check.bscBlock.
  "gap-minutes": async (c) => {
    const rec = readJson(c.file);
    const txid = c.check.zcashTx ?? rec.fill.txid;
    const block = c.check.bscBlock ?? rec.payouts[0].block;
    const r = await politeFetch(`https://api.blockchair.com/zcash/dashboards/transaction/${txid}`);
    if (!r.ok) throw new Error(`Blockchair HTTP ${r.status}`);
    const t = (await r.json()).data?.[txid]?.transaction;
    if (!t) throw new Error(`Zcash transaction ${txid} not found`);
    const b = await bsc("eth_getBlockByNumber", ["0x" + block.toString(16), false]);
    const zec = Date.parse(t.time.replace(" ", "T") + "Z") / 1000;
    // zcashLast: the BNB Chain block came first and the Zcash transaction is the payout.
    const seconds = (parseInt(b.timestamp, 16) - zec) * (c.check.zcashLast ? -1 : 1);
    return Math.floor(seconds / 60);
  },
  // Public links between the deposit wallet and the payout path, read from the chain alone: the
  // deposit's sender and value, the withdrawal's sender, the address the pool paid, and the
  // forward's sender and receiver. The deposit must be into the pool's entrypoint before the
  // withdrawal; the withdrawal must pay the recipient in a log from the pool's relay contract; the
  // recipient must have no code and no transaction but the forward; and the forward must go to the
  // recorded 1Click deposit address. Returns how many distinct payout-path addresses are the
  // deposit wallet.
  "shared-addresses": async (c) => {
    const [dep, wd, fw] = c.check.files.map(readJson);
    const [dtx, drc, wtx, wrc, ftx, frc] = await Promise.all([
      bsc("eth_getTransactionByHash", [dep.hash]),
      bsc("eth_getTransactionReceipt", [dep.hash]),
      bsc("eth_getTransactionByHash", [wd.hash]),
      bsc("eth_getTransactionReceipt", [wd.hash]),
      bsc("eth_getTransactionByHash", [fw.hash]),
      bsc("eth_getTransactionReceipt", [fw.hash]),
    ]);
    if (!dtx || !drc || !wtx || !wrc || !ftx || !frc)
      throw new Error("a transaction was not found");
    if (drc.status !== "0x1" || wrc.status !== "0x1" || frc.status !== "0x1")
      throw new Error("a transaction reverted");
    if (lc(dtx.to) !== lc(dep.pool.entrypoint)) throw new Error("the deposit is not into the pool");
    if (BigInt(dtx.value).toString() !== dep.valueWei)
      throw new Error(`the deposit moved ${BigInt(dtx.value)} wei, not ${dep.valueWei}`);
    if (lc(dtx.from) !== lc(dep.from))
      throw new Error("the deposit's sender differs from the file");
    if (parseInt(drc.blockNumber, 16) >= parseInt(wrc.blockNumber, 16))
      throw new Error("the withdrawal is not after the deposit");
    if (lc(wtx.to) !== lc(wd.to)) throw new Error("the withdrawal is not to the relay contract");
    const topic = `0x${"0".repeat(24)}${lc(wd.recipient).slice(2)}`;
    const paid = wrc.logs.some(
      (l) => lc(l.address) === lc(wd.to) && l.topics.some((t) => lc(t) === topic),
    );
    if (!paid) throw new Error(`no log from the relay contract pays ${wd.recipient}`);
    if (lc(ftx.from) !== lc(wd.recipient)) throw new Error("the forward is not from the recipient");
    if (lc(ftx.to) !== lc(fw.oneClick.depositAddress))
      throw new Error("the forward is not to the recorded 1Click deposit address");
    const [nonce, code] = await Promise.all([
      bsc("eth_getTransactionCount", [wd.recipient, "latest"]),
      bsc("eth_getCode", [wd.recipient, "latest"]),
    ]);
    if (code !== "0x") throw new Error("the recipient has contract code");
    if (parseInt(nonce, 16) !== 1)
      throw new Error(
        `the recipient sent ${parseInt(nonce, 16)} transactions, not just the forward`,
      );
    const path = new Set([wtx.from, wd.recipient, ftx.to].map(lc));
    return [...path].filter((a) => a === lc(dtx.from)).length;
  },
  // How many files in a folder have a given marker in their name (e.g. failed runs, never deleted).
  "glob-count": async (c) =>
    readdirSync(join(ROOT, c.check.pattern)).filter((f) =>
      [c.check.contains].flat().every((s) => f.includes(s)),
    ).length,
  // NEAR transactions, from the NearBlocks API: each one exists and succeeded, with the recorded
  // signer, receiver and action. Returns how many match.
  // With check.oneClick, the deposit addresses of the swaps: 1Click's own status must list every
  // recorded NEAR transaction among its nearTxHashes, so the NEAR side is tied to those swaps.
  "near-txs": async (c) => {
    const rec = readJson(c.file);
    if (c.check.oneClick) {
      const listed = new Set();
      for (const a of c.check.oneClick) {
        const st = await oneClickStatus(a);
        for (const h of st.swapDetails?.nearTxHashes ?? [])
          listed.add(typeof h === "string" ? h : h.hash);
      }
      // oneClickCovers names the transactions those swaps must list; without it, every one.
      const covers = new Set(c.check.oneClickCovers ?? rec.nearTxs.map((t) => t.hash));
      const missing = rec.nearTxs
        .filter((t) => covers.has(t.hash) && !listed.has(t.hash))
        .map((t) => t.hash);
      if (missing.length) throw new Error(`1Click's status does not list ${missing.join(", ")}`);
    }
    let ok = 0;
    for (const want of rec.nearTxs) {
      const r = await politeFetch(`https://api.nearblocks.io/v1/txns/${want.hash}`);
      if (!r.ok) throw new Error(`NearBlocks HTTP ${r.status} for ${want.hash}`);
      const t = (await r.json()).txns?.[0];
      if (!t) throw new Error(`NEAR transaction ${want.hash} not found`);
      const got = {
        signer: t.signer_account_id,
        receiver: t.receiver_account_id,
        method: t.actions?.[0]?.method,
        success: t.outcomes?.status === true,
      };
      for (const k of Object.keys(got))
        if (String(got[k]) !== String(want[k]))
          throw new Error(`${want.hash} ${k}: chain says ${got[k]}, file says ${want[k]}`);
      ok++;
    }
    return ok;
  },
  // A Zcash transaction, from the Blockchair API: the recorded block, and how much it moved into the
  // shielded pool (shielded_value_delta, in zatoshis). The recipient is shielded, so no explorer shows it.
  "zcash-tx": async (c) => {
    const rec = readJson(c.file);
    const r = await politeFetch(
      `https://api.blockchair.com/zcash/dashboards/transaction/${rec.txid}`,
    );
    if (!r.ok) throw new Error(`Blockchair HTTP ${r.status}`);
    const d = (await r.json()).data?.[rec.txid];
    const t = d?.transaction;
    if (!t) throw new Error(`Zcash transaction ${rec.txid} not found`);
    if (String(t.block_id) !== String(rec.block))
      throw new Error(`block: chain says ${t.block_id}, file says ${rec.block}`);
    // A record that names the address it spent from is checked against the chain's inputs too.
    if (rec.from && !(d.inputs ?? []).some((i) => i.recipient === rec.from))
      throw new Error(`no input from ${rec.from}: the chain shows other inputs`);
    return c.check.field ? t[c.check.field] : t.shielded_value_delta;
  },
  // The live site answers 200 and shows the given strings.
  http: async (c) => {
    const r = await fetch(c.check.url, { signal: AbortSignal.timeout(30000) });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    const body = await r.text();
    for (const s of c.check.contains)
      if (!body.includes(s)) throw new Error(`page does not contain "${s}"`);
    return c.value;
  },
};
const NETWORK = NETWORK_CHECKS;

let pass = 0;
let fail = 0;
let skip = 0;
for (const [key, c] of Object.entries(claims.claims)) {
  if (c.status !== "VERIFIED") {
    console.log(`SKIP  ${key}: UNVERIFIED (${c.why ?? "no reproducible check yet"})`);
    skip++;
    continue;
  }
  if (!existsSync(join(ROOT, c.file))) {
    console.log(`FAIL  ${key}: evidence file ${c.file} is missing`);
    fail++;
    continue;
  }
  if (OFFLINE && NETWORK.has(c.check.type)) {
    console.log(`SKIP  ${key}: needs the network (run without --offline)`);
    skip++;
    continue;
  }
  try {
    const got = await CHECKS[c.check.type](c);
    if (String(got) !== String(c.value)) throw new Error(`expected ${c.value}, got ${got}`);
    const from = NETWORK.has(c.check.type) ? "public data" : "a file in this repo";
    console.log(`PASS  ${key}: ${c.value} ${c.unit} (from ${from})`);
    pass++;
  } catch (e) {
    console.log(`FAIL  ${key}: ${e.message}`);
    fail++;
  }
}
// The README's results block must be exactly what claims.json renders to.
try {
  const readme = readFileSync(join(ROOT, "README.md"), "utf8");
  if (current(readme) !== render(claims))
    throw new Error("README.md differs from evidence/claims.json (run pnpm readme)");
  if (current(readme, LIMITS_START, LIMITS_END) !== renderUnverified(claims))
    throw new Error(
      "README.md's unverified list differs from evidence/claims.json (run pnpm readme)",
    );
  if (current(readme, ALL_START, ALL_END) !== renderAll(claims))
    throw new Error(
      "README.md's results table differs from evidence/claims.json (run pnpm readme)",
    );
  console.log(
    "PASS  readme: headline, results table and unverified list match evidence/claims.json",
  );
  pass++;
} catch (e) {
  console.log(`FAIL  readme: ${e.message}`);
  fail++;
}
console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped`);
process.exit(fail ? 1 : 0);
