import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// Renders the README's results block from evidence/claims.json. Used by scripts/fill-readme.mjs
// (writes it) and scripts/verify.mjs (fails if the README no longer matches). Values come only
// from VERIFIED claims; a row whose claim is not VERIFIED is left out, and UNVERIFIED claims
// are listed in docs/limits.md, between its own markers.

// Prettier leaves the block alone, so the README holds exactly what render() returns.
export const START =
  "<!-- prettier-ignore-start -->\n<!-- proof:start (written by scripts/fill-readme.mjs from evidence/claims.json; do not edit by hand) -->";
export const END = "<!-- proof:end -->\n<!-- prettier-ignore-end -->";

const bsc = (h) => `https://bscscan.com/tx/${h}`;
const near = (h) => `https://nearblocks.io/txns/${h}`;
const zec = (h) => `https://blockchair.com/zcash/transaction/${h}`;
const link = (label, url) => `[${label}](${url})`;
// An evidence file, linked by what it is rather than by its path.
const rec = (f, label = "record") => `[${label}](${f})`;
// Product rules quoted in prose come from the core source, read as text so this script needs
// no build: `code.waitStart` is the number of later deposits a new transfer waits for, and so on.
export function codeConstants() {
  const src = (f) => readFileSync(join(ROOT, "packages/core/src", f), "utf8");
  const num = (text, re, name) => {
    const m = text.match(re);
    if (!m) throw new Error(`README marks: ${name} not found in packages/core/src`);
    return m.slice(1).reduce((a, x) => a * Number(x.replace(/_/g, "")), 1);
  };
  const pool = src("pool.ts");
  const gate = src("gate.ts");
  const hold = src("hold.ts");
  const group = src("group.ts");
  return {
    waitMin: num(pool, /WAIT_DEPOSITS = \{ min: (\d+)/, "WAIT_DEPOSITS min"),
    waitMax: num(pool, /WAIT_DEPOSITS = \{ min: \d+, max: (\d+)/, "WAIT_DEPOSITS max"),
    waitStart: num(pool, /WAIT_DEPOSITS = .*start: (\d+)/, "WAIT_DEPOSITS start"),
    waitHoursEach:
      num(pool, /WAIT_SECONDS_EACH = (\d+) \* (\d+) \* (\d+)/, "WAIT_SECONDS_EACH") / 3600,
    releaseMinHours: num(gate, /RELEASE_DELAY = \{ minSeconds: ([\d_]+)/, "RELEASE_DELAY") / 3600,
    releaseMaxHours: num(gate, /maxSeconds: (\d+) \* ([\d_]+)/, "RELEASE_DELAY") / 3600,
    holdMinHours: num(hold, /minHoldMs: (\d+) \* ([\d_]+)/, "HOLD_DEFAULTS") / 3_600_000,
    holdMaxHours: num(hold, /maxHoldMs: (\d+) \* ([\d_]+)/, "HOLD_DEFAULTS") / 3_600_000,
    maxPayees: num(group, /MAX_GROUP_PAYEES = (\d+)/, "MAX_GROUP_PAYEES"),
  };
}

const n = (v) => Number(v).toLocaleString("en-US");
const zats = (v) => `${(Number(v) / 1e8).toFixed(8)} ZEC`;
/** Wei as BNB, trimmed: 20000000000000000 → "0.02 BNB". */
const bnb = (v) => `${(Number(BigInt(v) / 10n ** 10n) / 1e8).toString()} BNB`;

const DEPOSIT = "0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167";
const WITHDRAWAL = "0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7";
const FORWARD = "0x4b03f18e1cdaec8bd43ad30aefdde7209f3dc8e9063c769cd2508efda0dfb29c";
const PAYOUT = "53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644";
const TEST_DEPOSIT = "0xbec85837c5ff06f4525b6e53ca98db7df14cc74a413b0ad6c0c7aaced43d4334";
const TEST_WITHDRAWAL = "0x5dd814f66aefd6b6d4839c6b2a43efc09431107294032a1cd0544f904512ed28";
const TEST_FORWARD = "0xb19a6fc4c31e02b136cfc143aa7755290617443ade8b0f4e15b24f99e10238ce";
const TEST_PAYOUT = "85794a87002907fcaead96d076f57ccbac6dda3231ce551eab430796c9e54409";
const DIRECT = "0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276";
const DEC22_PAYOUT = "808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68";
// Dec 23: paid in a browser on the live site, from the NoirWallet extension.
const POCKET_ZEC = "143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0";
const HOLD_ZEC = "fea6c23e5687e9f21de049cc750d5bbb5904ba5caadee1d22dcd26cac6cd7cce";
const SHIELD_ZEC = "83552a71cf7827821bee605420fd98addded532c700db65a2f4e0d76997e4782";
const BROWSER_DEPOSIT = "0x90827af35662752b7cb4938aeac9a15b62322d5226dc0f00b44ccc6bb6f95a87";
const BROWSER_RUN = "evidence/runs/2026-12-23T19-08Z-browser-noirwallet-PASS.json";
const SCREENS = "evidence/chain/browser-2026-12-23/screens/";
// Dec 25: a pay link paid from NoirWallet, in browsers on the live site.
const LINK_ZEC = "35ed367ae57cabc9917bf1b765b5f9e86d9bb04382e593fbbae570081b8bc635";
const LINK_DEPOSIT = "0xa3e10ba74b5870c5cbd3b1b10e7bf85077a873c0ddacd7a393370e38ea6f8d01";
// Dec 25: two pay links paid with one ZEC payment.
const INVOICES_ZEC = "5d8210c9ef76e59a36c2457fc7f5dce9ecbab519b6c6905d8e555e3d3893244f";
const INVOICE_1 = "0xe635a88aa1f64897469d2dd7592a39f278c50b52bb6da6488cc99519808f9bdc";
const INVOICE_2 = "0x53fcf783bf9c2cf59f3042c6939dfb4bc3278e26dc9a3ffcf5f5161c2089bdbb";
// Dec 25: a Pocket held for over two hours, then spent into the pool.
const PP_ZEC = "500f6da5bae329ff92816b9470f8e7ffa3b9950c41cd5468ae7fdec5ae3207fa";
const PP_DEPOSIT = "0x88bc96f8cb23248fb3dfa0f7092e264a21fdbcacac738038209451158a924ddb";
const PAYOUTS = [
  "0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae",
  "0xd38e34089c2bfbc4d122e3c4c3c316f40ed4b2c47c2f625de808d947f93d6f07",
  "0x6145b4ff12d89bf20b276838a894c364c1c3ce013226b8c66c3f293384fdd7b7",
];
const PAY_RECORD = "evidence/chain/pay-people/payouts.json";

// [claim id, date of the event, result text, value text, proof]
const ROWS = [
  [
    "pay_link_paid",
    "Dec 25",
    "A pay link for 0.02 BNB, paid in a browser on the live site with one NoirWallet approval: ZEC sent to 1Click",
    (c) => zats(c.value),
    (c) => `${link("Zcash transaction", zec(LINK_ZEC))} · ${rec(c.file)}`,
  ],
  [
    "pay_link_transparent_inputs",
    "Dec 25",
    "Transparent inputs of that payment",
    (c) => `${n(c.value)}: paid from the shielded pool`,
    (c) => `${link("Zcash transaction", zec(LINK_ZEC))} · ${rec(c.file)}`,
  ],
  [
    "pay_link_deposited",
    "Dec 25",
    "That link's BNB, deposited into Privacy Pools v2 from its one-time address by the receiver's browser",
    (c) => bnb(c.value),
    (c) => `${link("BscScan", bsc(LINK_DEPOSIT))} · ${rec(c.file)}`,
  ],
  [
    "invoices_paid",
    "Dec 25",
    "Two more pay links for 0.02 BNB each, from two browsers, paid together with one NoirWallet approval: ZEC sent to 1Click",
    (c) => zats(c.value),
    (c) => `${link("Zcash transaction", zec(INVOICES_ZEC))} · ${rec(c.file)}`,
  ],
  [
    "invoices_transparent_inputs",
    "Dec 25",
    "Transparent inputs of that payment",
    (c) => `${n(c.value)}: paid from the shielded pool`,
    (c) => `${link("Zcash transaction", zec(INVOICES_ZEC))} · ${rec(c.file)}`,
  ],
  [
    "invoice_first_deposited",
    "Dec 25",
    "The first link's BNB, deposited into Privacy Pools v2 by its receiver's browser",
    (c) => bnb(c.value),
    (c) => `${link("BscScan", bsc(INVOICE_1))} · ${rec(c.file)}`,
  ],
  [
    "invoice_second_deposited",
    "Dec 25",
    "The second link's BNB, deposited into Privacy Pools v2 by its receiver's browser",
    (c) => bnb(c.value),
    (c) => `${link("BscScan", bsc(INVOICE_2))} · ${rec(c.file)}`,
  ],
  [
    "pocket_pool_paid",
    "Dec 25",
    "A Pocket on NEAR's private shard, filled with one NoirWallet approval: ZEC sent to 1Click",
    (c) => zats(c.value),
    (c) => `${link("Zcash transaction", zec(PP_ZEC))} · ${rec(c.file)}`,
  ],
  [
    "pocket_pool_transparent_inputs",
    "Dec 25",
    "Transparent inputs of that payment",
    (c) => `${n(c.value)}: paid from the shielded pool`,
    (c) => `${link("Zcash transaction", zec(PP_ZEC))} · ${rec(c.file)}`,
  ],
  [
    "pocket_pool_deposited",
    "Dec 25",
    "That Pocket's BNB, deposited into Privacy Pools v2 from a one-time address",
    (c) => bnb(c.value),
    (c) => `${link("BscScan", bsc(PP_DEPOSIT))} · ${rec(c.file)}`,
  ],
  [
    "pocket_pool_minutes",
    "Dec 25",
    "Time from that ZEC payment to the pool deposit",
    (c) => c.unit.match(/\((.+)\)/)[1],
    (c) => rec(c.file),
  ],
  [
    "group_paid",
    "Dec 23",
    "Paid from a Pocket in a browser on the live site: USDT three BNB Chain addresses received, from one NoirWallet payment",
    (c) => c.value,
    (c) =>
      `${PAYOUTS.map((h, i) => link(`payout ${String(i + 1)}`, bsc(h))).join(" · ")} · ${rec(c.file)}`,
  ],
  [
    "pocket_wait_minutes",
    "Dec 23",
    "Minutes the ZEC sat on NEAR's private shard between the NoirWallet payment and the first payout",
    (c) => n(c.value),
    (c) => rec(c.file),
  ],
  [
    "pocket_payout_seconds",
    "Dec 23",
    "Pressing Spend on a filled Pocket to USDT paid on BNB Chain: the slowest of three",
    (c) => `${n(c.value)} seconds`,
    () => link("record", "evidence/chain/pay-people/payouts.json"),
  ],
  [
    "pocket_returned",
    "Dec 23",
    "After its hold on NEAR's private shard, ZEC the emptied Pocket sent back to shielded Zcash, recorded from 1Click's status",
    (c) => zats(c.value),
    (c) =>
      `${link("Zcash transaction", zec("e82ebb5ae2d4e62e365e2322d285689e8430a6283fb8f404530e778d08867399"))} · ${rec(c.file)}`,
  ],
  [
    "browser_pocket_paid",
    "Dec 23",
    "Paid in a browser on the live site with one NoirWallet approval: ZEC sent to 1Click for a Pocket on NEAR's private shard",
    (c) => zats(c.value),
    (c) =>
      `${link("Zcash transaction", zec(POCKET_ZEC))} · ${rec(c.file)} · ${link("screens", SCREENS)}`,
  ],
  [
    "browser_pocket_transparent_inputs",
    "Dec 23",
    "Transparent inputs of that payment, which an explorer would show as the payer",
    (c) => `${n(c.value)}: paid from the shielded pool`,
    (c) => `${link("Zcash transaction", zec(POCKET_ZEC))} · ${rec(c.file)}`,
  ],
  [
    "browser_hold_in_paid",
    "Dec 23",
    "Paid the same way: ZEC sent to 1Click for a Bring back transfer (ZEC → BNB), held on NEAR's private shard for a random 2–12 h before it pays 0.02 BNB into the pool",
    (c) => zats(c.value),
    (c) => `${link("Zcash transaction", zec(HOLD_ZEC))} · ${rec(c.file)}`,
  ],
  [
    "browser_hold_in_released",
    "Dec 24",
    "That transfer released later, with the tab left open: BNB deposited into Privacy Pools v2 from a one-time address",
    (c) => bnb(c.value),
    (c) =>
      `${link("BscScan", bsc("0x5c07fee0dedcbff2aead3b15a66450e25c8d574599660e9a3e092f0087a9a765"))} · ${rec(c.file)} · ${rec("evidence/runs/2026-12-24T01-58Z-hold-in-release-PASS.json", "run")}`,
  ],
  [
    "browser_hold_in_transparent_inputs",
    "Dec 23",
    "Transparent inputs of that payment",
    (c) => `${n(c.value)}: paid from the shielded pool`,
    (c) => `${link("Zcash transaction", zec(HOLD_ZEC))} · ${rec(c.file)}`,
  ],
  [
    "browser_shield",
    "Dec 23",
    "ZEC that NoirWallet's Shield moved into the shielded pool first",
    (c) => zats(c.value),
    (c) => `${link("Zcash transaction", zec(SHIELD_ZEC))} · ${rec(c.file)}`,
  ],
  [
    "browser_bridge_out_deposit",
    "Dec 23",
    "A Keep in Zcash transfer pressed in the same browser: BNB deposited into Privacy Pools v2 from a BNB Chain wallet, then stopped on Dec 26 before its payout",
    (c) => bnb(c.value),
    (c) => `${link("BscScan", bsc(BROWSER_DEPOSIT))} · ${rec(c.file)} · ${rec(BROWSER_RUN, "run")}`,
  ],
  [
    "withdraw_run",
    "Dec 26",
    "Withdraw in the app: BNB taken out of Privacy Pools v2 by its relayer, in seven withdrawals to one address, which ties those seven together",
    (c) => bnb(c.value),
    (c) =>
      `${link("first", bsc("0x8d947876339d254064232ab26373017304c4288893ec5e5d8e70eaebee5823ae"))} · ${link("last", bsc("0xfe5799a04028fa2a3027faeaaebcf416415e177f8c76c98d0a59a46192e1cede"))} · ${rec(c.file)} · ${rec("evidence/runs/2026-12-26T22-35Z-withdraw-PASS.json", "run")}`,
  ],
  [
    "bridge_out_unlinked",
    "Dec 18–22",
    "A Keep in Zcash transfer in the live app: BNB Chain wallet → Privacy Pools v2 → relayed withdrawal → confidential NEAR Intents swap → shielded ZEC. Addresses on its payout path that are the depositing wallet",
    (c) => `${c.value} of ${c.unit.match(/of (\d+)/)[1]}`,
    (c) =>
      `${link("deposit", bsc(DEPOSIT))} · ${link("withdrawal", bsc(WITHDRAWAL))} · ${link("forward", bsc(FORWARD))} · ${link("payout", zec(PAYOUT))} · ${rec(c.file)}`,
  ],
  [
    "bridge_out_delivered",
    "Dec 22",
    "ZEC delivered to the shielded address, recorded from 1Click's status (the Zcash transaction moved a little more into the shielded pool than that)",
    (c) => zats(c.value),
    (c) => `${link("Zcash transaction", zec(PAYOUT))} · ${rec(c.file)}`,
  ],
  [
    "bridge_out_confidential",
    "Dec 22",
    "Confidentiality of its NEAR Intents swap, recorded from 1Click's status",
    (c) => `\`${c.value}\``,
    (c) =>
      `${link("NEAR transaction", near("4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF"))} · ${rec(c.file)}`,
  ],
  [
    "bridge_out_near",
    "Dec 22",
    "NEAR transactions of that swap, all succeeded",
    (c) => n(c.value),
    (c) => rec(c.file),
  ],
  [
    "bridge_out_crowd_at_deposit",
    "Dec 18",
    "BNB deposits already in the pool when its 0.02 BNB went in",
    (c) => n(c.value),
    (c) => rec(c.file),
  ],
  [
    "bridge_out_deposits_between",
    "Dec 18–22",
    "BNB deposits that came in between its deposit and its withdrawal",
    (c) => n(c.value),
    (c) => rec(c.file),
  ],
  [
    "bridge_out_candidates",
    "Dec 22",
    "Deposits made before the withdrawal that could have funded it, leaving out those a ragequit has named",
    (c) => n(c.value),
    (c) => rec(c.file),
  ],
  [
    "bridge_out_same_size",
    "Dec 22",
    (C) => `Of those, deposits of exactly ${bnb(C.bridge_out_deposit.value)}, the same size`,
    (c) => n(c.value),
    (c) => rec(c.file),
  ],
  [
    "bridge_out_exited",
    "Dec 22",
    "Earlier deposits left out because a ragequit named them: they left in public, so they can't have funded it",
    (c) => n(c.value),
    (c) => rec(c.file),
  ],
  [
    "pool_deposits_30d",
    "Nov 23 – Dec 22",
    "BNB deposits into the pool in 30 days, which set how long the 5-deposit wait takes",
    (c) => `${n(c.value)}, about ${n(Math.round(c.value / 30))} a day`,
    () =>
      link(
        "ASP snapshot",
        "https://api-v2.0xbow.io/56/public/event-snapshot/payload?entrypoint=0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3",
      ),
  ],
  [
    "refusals",
    "Dec 23",
    "Bad inputs from a frozen set that the app's own checks refuse before paying, signing or sending (run offline, no network)",
    (c) => `${c.value} ${c.unit.replace(/ refused for the right reason/, "")}`,
    (c) => `${rec(c.file, "run")} · ${rec("evidence/frozen/refusals.json", "set")}`,
  ],
  [
    "signature_only",
    "Dec 23",
    "Of those, tampered 1Click quotes that only the quote signature stops",
    (c) => n(c.value),
    (c) => rec(c.file, "run"),
  ],
  [
    "near_status_runs",
    "Dec 21–23",
    "NEAR Intents status runs of the live site, hourly from Dec 21 (the last two are reruns 15 seconds apart), failures kept",
    (c) => `${n(c.value)} (${c.unit.match(/\((.*)\)/)[1]})`,
    (c) =>
      `${link("status page", "https://underpass.linoxbt.tech/app/trace#status")} · ${rec(c.file, "runs")}`,
  ],
  [
    "private_shard_up",
    "Dec 21–23",
    "Of those, runs where a private account signed in and read its balance",
    (c) => `${n(c.value)} ${c.unit}`,
    (c) => rec(c.file, "runs"),
  ],
  [
    "shielded_payout",
    "Dec 22",
    "The NEAR and Zcash half alone, no pool and no wait: ZEC the payout moved into Zcash's shielded pool after a hold on NEAR's private shard",
    (c) => zats(c.value),
    (c) =>
      `${link("BNB in", bsc(DIRECT))} · ${link("Zcash out", zec(DEC22_PAYOUT))} · ${rec(c.file)}`,
  ],
  [
    "baseline_sender_candidates",
    "Dec 22",
    "Baseline, the same swap without the pool: wallets it traces to",
    (c) => n(c.value),
    (c) => `${link("BscScan", bsc(DIRECT))} · ${rec(c.file)}`,
  ],
  [
    "crowd_at_deposit",
    "Dec 22",
    "A second Keep in Zcash transfer through the live app: BNB deposits already in the pool when its 0.02 BNB went in",
    (c) => n(c.value),
    () => `${link("BscScan", bsc(TEST_DEPOSIT))} · ${rec("evidence/chain/bsc-pool-deposit.json")}`,
  ],
  [
    "test_deposits_between",
    "Dec 22–23",
    "BNB deposits that came in between that deposit and its withdrawal",
    (c) => n(c.value),
    (c) => rec(c.file),
  ],
  [
    "test_deposit_unlinked",
    "Dec 23",
    "Addresses on that transfer's BNB Chain path out that are the depositing wallet",
    (c) => `${c.value} of ${c.unit.match(/of (\d+)/)[1]}`,
    (c) =>
      `${link("withdrawal", bsc(TEST_WITHDRAWAL))} · ${link("forward", bsc(TEST_FORWARD))} · ${rec(c.file)}`,
  ],
  [
    "test_swap_recipient",
    "Dec 23",
    "Recipient of its swap, recorded from 1Click's status",
    () => "a private account, not a Zcash address",
    (c) => rec(c.file),
  ],
  [
    "test_hold_minutes",
    "Dec 23–24",
    "Minutes from its BNB leaving for the swap to its ZEC payout, held on NEAR's private shard in between",
    (c) => n(c.value),
    (c) => rec(c.file),
  ],
  [
    "test_payout",
    "Dec 24",
    "ZEC its payout moved into Zcash's shielded pool",
    (c) => zats(c.value),
    (c) =>
      `${link("Zcash transaction", zec(TEST_PAYOUT))} · ${rec(c.file)} · ${rec("evidence/runs/2026-12-24T08-17Z-test-keep-delivered-PASS.json", "run")}`,
  ],
  [
    "unit_tests",
    "Dec 25",
    "Unit tests passing (simulated: fakes stand in for the chains and 1Click)",
    (c) => `${n(c.value)} ${c.unit.replace(/^tests /, "")}`,
    (c) => rec(c.file, "run"),
  ],
  [
    "early_failures",
    "Dec 22",
    "Failed live runs on the first day (Dec 22), kept in the append-only runs folder",
    (c) => n(c.value),
    () => link("runs", "evidence/runs/"),
  ],
];

export const LIMITS_START =
  "<!-- prettier-ignore-start -->\n<!-- unverified:start (written by scripts/fill-readme.mjs from evidence/claims.json; do not edit by hand) -->";
export const LIMITS_END = "<!-- unverified:end -->\n<!-- prettier-ignore-end -->";

/** The claims that are not VERIFIED, as bullets for docs/limits.md. */
export function renderUnverified(claims) {
  const items = Object.values(claims.claims)
    .filter((c) => c.status !== "VERIFIED")
    .map(
      (c) => `- **Not shown yet:** ${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}: ${c.why}.`,
    );
  return [LIMITS_START, ...items, LIMITS_END].join("\n");
}

// The first screen: the transfer, what it delivered, the baseline, and the limit on its crowd.
const HEADLINE = [
  [
    "group_paid",
    "Dec 23",
    "Spent from shielded ZEC with one NoirWallet approval, held on NEAR's private shard, then paid to three BNB Chain addresses in a browser on the live site: USDT each received",
    (c) => c.value,
    () =>
      `${link("Zcash payment", zec(POCKET_ZEC))} · ${PAYOUTS.map((h, i) => link(`payout ${String(i + 1)}`, bsc(h))).join(" · ")} · ${link("record", PAY_RECORD)}`,
  ],
  [
    "pocket_payout_seconds",
    "Dec 23",
    "Pressing Spend on a filled Pocket to USDT paid on BNB Chain: the slowest of three",
    (c) => `${n(c.value)} seconds`,
    () => link("record", "evidence/chain/pay-people/payouts.json"),
  ],
  [
    "browser_pocket_transparent_inputs",
    "Dec 23",
    "Transparent inputs of that Zcash payment, which an explorer would show as the payer",
    (c) => `${n(c.value)}: paid from the shielded pool`,
    () => `${link("Zcash transaction", zec(POCKET_ZEC))} · ${link("screens", SCREENS)}`,
  ],
  [
    "pocket_wait_minutes",
    "Dec 23",
    "Minutes the ZEC sat on NEAR's private shard before the first payout",
    (c) => n(c.value),
    () => link("trace it yourself", "https://underpass.linoxbt.tech/app/trace#transactions"),
  ],
  [
    "pocket_returned",
    "Dec 23",
    "After its hold on NEAR's private shard, ZEC the emptied Pocket sent back to shielded Zcash, recorded from 1Click's status",
    (c) => zats(c.value),
    (c) =>
      `${link("Zcash transaction", zec("e82ebb5ae2d4e62e365e2322d285689e8430a6283fb8f404530e778d08867399"))} · ${rec(c.file)}`,
  ],
  [
    "bridge_out_unlinked",
    "Dec 18–22",
    "A Keep in Zcash transfer in the live app, BNB Chain → Privacy Pools v2 → confidential NEAR Intents swap → shielded ZEC: addresses on its payout path that are the depositing wallet",
    (c) => `${c.value} of ${c.unit.match(/of (\d+)/)[1]}`,
    () =>
      `${link("deposit", bsc(DEPOSIT))} · ${link("withdrawal", bsc(WITHDRAWAL))} · ${link("forward", bsc(FORWARD))} · ${link("record", "evidence/runs/bridge-out.json")}`,
  ],
  [
    "bridge_out_delivered",
    "Dec 22",
    "Shielded ZEC 1Click delivered for its 0.02 BNB, with confidentiality `advanced`",
    (c) => zats(c.value),
    () =>
      `${link("Zcash transaction", zec(PAYOUT))} · ${link("NEAR transaction", near("4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF"))}`,
  ],
  [
    "baseline_sender_candidates",
    "Dec 22",
    "Baseline: the same swap without the pool, wallets it traces to",
    (c) => n(c.value),
    () =>
      `${link("BscScan", bsc(DIRECT))} · ${link("observer baseline", "evidence/baseline/observer.md")}`,
  ],
  [
    "bridge_out_same_size",
    "Dec 18–22",
    (C) =>
      `Its crowd: deposits of exactly ${bnb(C.bridge_out_deposit.value)} the withdrawal could have spent, its own included, in a pool that takes about ${n(Math.round(C.pool_deposits_30d.value / 30))} BNB deposit a day`,
    (c, C) => `${n(c.value)} same size; ${n(C.pool_deposits_30d.value)} deposits in 30 days`,
    () => link("trace it yourself", "https://underpass.linoxbt.tech/app/trace"),
  ],
];

export const ALL_START =
  "<!-- prettier-ignore-start -->\n<!-- results:start (written by scripts/fill-readme.mjs from evidence/claims.json; do not edit by hand) -->";
export const ALL_END = "<!-- results:end -->\n<!-- prettier-ignore-end -->";

function rowsOf(list, C) {
  const missing = list.filter(([id]) => C[id]?.status !== "VERIFIED").map(([id]) => id);
  if (missing.length)
    throw new Error(`README rows without a VERIFIED claim: ${missing.join(", ")}`);
  return list.map(
    ([id, date, text, value, proof]) =>
      `| ${date} | ${typeof text === "function" ? text(C) : text} | ${value(C[id], C)} | ${proof(C[id])} |`,
  );
}

/**
 * Check types that read public data (a chain, an explorer, the ASP snapshot).
 * The rest (json, sha256, glob-count) read files in this repo: recorded runs and frozen sets.
 */
export const NETWORK_CHECKS = new Set([
  "bsc-tx",
  "direct-sender",
  "pool-crowd",
  "pool-between",
  "pool-candidates",
  "pool-window",
  "zcash-paid",
  "bep20-transfers",
  "gap-minutes",
  "shared-addresses",
  "relayed-withdrawals",
  "http",
  "near-txs",
  "zcash-tx",
]);

/** How many VERIFIED claims `pnpm verify` rechecks from public data, and how many from files. */
export function sourceCounts(claims) {
  const verified = Object.values(claims.claims).filter((c) => c.status === "VERIFIED");
  const fromPublic = verified.filter((c) => NETWORK_CHECKS.has(c.check.type)).length;
  return { public: fromPublic, files: verified.length - fromPublic, all: verified.length };
}

export function render(claims) {
  const C = claims.claims;
  if (C.bridge_out_unlinked.value !== 0)
    throw new Error("the lead line assumes 0 shared addresses");
  if (C.bridge_out_confidential.value !== "advanced")
    throw new Error("the lead line assumes a confidential swap");
  const lead =
    `On Dec 23, 2026 one approval in NoirWallet spent shielded ZEC into a Pocket on NEAR's private shard. ` +
    `${n(C.pocket_wait_minutes.value)} minutes later it paid three addresses on BNB Chain exactly ${C.group_paid.value.replace(/, (?=[^,]*$)/, " and ")} USDT. ` +
    `The Zcash payment has ${n(C.browser_pocket_transparent_inputs.value)} transparent inputs, so no Zcash explorer names who paid. ` +
    `Before that, on Dec 18, ${bnb(C.bridge_out_deposit.value)} left a public wallet and arrived on Dec 22 as ${zats(C.bridge_out_delivered.value)} shielded, ` +
    `through ${C.bridge_out_unlinked.unit.match(/of (\d+)/)[1]} addresses, none of them that wallet.`;
  return [
    START,
    "",
    `**${lead}**`,
    "",
    "| Date | Result | Value | Proof |",
    "| --- | --- | --- | --- |",
    ...rowsOf(HEADLINE, C),
    "",
    "Each row is a VERIFIED claim in [the claims file](evidence/claims.json); every checked result is [listed below](#every-checked-result).",
    "",
    END,
  ].join("\n");
}

/** Every VERIFIED result, rechecked by pnpm verify, for its own section. */
export function renderAll(claims) {
  const C = claims.claims;
  return [
    ALL_START,
    "",
    `\`pnpm verify\` rechecks each row, with no wallet and no key, and exits 1 if any differs. ${sourceCounts(claims).public} rows are read from public data (BNB Chain mainnet, the ASP's public snapshot, NearBlocks, Blockchair); the other ${sourceCounts(claims).files} are read from records and frozen files in this repo. Rows marked "recorded from 1Click's status" are among those: 1Click now shows a confidential swap's status only to a caller with a partner key.`,
    "",
    "| Date | Result | Value | Proof |",
    "| --- | --- | --- | --- |",
    ...rowsOf(ROWS, C),
    "",
    ALL_END,
  ].join("\n");
}

/** The text between a pair of markers, as it stands in a README. */
export function current(readme, start = START, end = END) {
  const a = readme.indexOf(start);
  const b = readme.indexOf(end);
  if (a < 0 || b < 0) throw new Error("README has no proof markers");
  return readme.slice(a, b + end.length);
}
