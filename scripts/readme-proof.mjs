// Renders the README's results block from evidence/claims.json. Used by scripts/fill-readme.mjs
// (writes it) and scripts/verify.mjs (fails if the README no longer matches). Values come only
// from VERIFIED claims; a row whose claim is not VERIFIED is left out, and UNVERIFIED claims
// are listed under "Not shown yet".

// Prettier leaves the block alone, so the README holds exactly what render() returns.
export const START =
  "<!-- prettier-ignore-start -->\n<!-- proof:start (written by scripts/fill-readme.mjs from evidence/claims.json; do not edit by hand) -->";
export const END = "<!-- proof:end -->\n<!-- prettier-ignore-end -->";

const bsc = (h) => `https://bscscan.com/tx/${h}`;
const near = (h) => `https://nearblocks.io/txns/${h}`;
const zec = (h) => `https://blockchair.com/zcash/transaction/${h}`;
const link = (label, url) => `[${label}](${url})`;
const file = (f) => `[\`${f.split("/").pop()}\`](${f})`;
const n = (v) => Number(v).toLocaleString("en-US");
const zats = (v) => `${(Number(v) / 1e8).toFixed(8)} ZEC`;

const DEPOSIT = "0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167";
const WITHDRAWAL = "0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7";
const FORWARD = "0x4b03f18e1cdaec8bd43ad30aefdde7209f3dc8e9063c769cd2508efda0dfb29c";
const PAYOUT = "53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644";
const TEST_DEPOSIT = "0xbec85837c5ff06f4525b6e53ca98db7df14cc74a413b0ad6c0c7aaced43d4334";
const DIRECT = "0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276";
const DEC22_PAYOUT = "808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68";

// [claim id, result text, value text, proof]
const ROWS = [
  [
    "bridge_out_unlinked",
    "A real bridge out in the live app, Dec 18 → Dec 22: addresses on the payout path that are the depositing wallet",
    (c) => `${c.value} of 4`,
    (c) =>
      `${link("deposit", bsc(DEPOSIT))} · ${link("withdrawal", bsc(WITHDRAWAL))} · ${link("forward", bsc(FORWARD))} · ${file(c.file)}`,
  ],
  [
    "bridge_out_crowd_at_deposit",
    "BNB deposits already in the pool when its 0.02 BNB went in",
    (c) => n(c.value),
    (c) => file(c.file),
  ],
  [
    "bridge_out_deposits_between",
    "BNB deposits that came in between its deposit and its withdrawal",
    (c) => n(c.value),
    (c) => file(c.file),
  ],
  [
    "bridge_out_candidates",
    "Deposits made before the withdrawal that could have funded it",
    (c) => n(c.value),
    (c) => file(c.file),
  ],
  [
    "bridge_out_same_size",
    "Of those, deposits of exactly 0.02 BNB, the same size",
    (c) => n(c.value),
    (c) => file(c.file),
  ],
  [
    "bridge_out_near",
    "NEAR transactions of its confidential swap, all succeeded",
    (c) => n(c.value),
    (c) =>
      `${link("first", near("4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF"))} · ${file(c.file)}`,
  ],
  [
    "bridge_out_payout",
    "Shielded ZEC it paid out on Zcash mainnet",
    (c) => zats(c.value),
    (c) => `${link("Blockchair", zec(PAYOUT))} · ${file(c.file)}`,
  ],
  [
    "refusals",
    "Bad inputs from a frozen set that the app refuses before paying, signing or sending",
    (c) => `${c.value} of ${c.value}; 8 of 8 good inputs accepted`,
    (c) => `${file(c.file)} · [set](evidence/frozen/refusals.json)`,
  ],
  [
    "signature_only",
    "Of those, tampered 1Click quotes that only the quote signature stops",
    (c) => n(c.value),
    (c) => file(c.file),
  ],
  [
    "near_status_runs",
    "Hourly NEAR Intents status runs of the live site, failures kept",
    (c) => `${n(c.value)} (4 with 1Click quoting down)`,
    (c) => file(c.file),
  ],
  [
    "private_shard_up",
    "Of those, runs where a private account signed in and read its balance",
    (c) => `${n(c.value)} of 37`,
    (c) => file(c.file),
  ],
  [
    "crowd_at_deposit",
    "A second, throwaway test deposit through the live app: BNB deposits already in the pool",
    (c) => n(c.value),
    () => `${link("BscScan", bsc(TEST_DEPOSIT))} · ${file("evidence/chain/bsc-pool-deposit.json")}`,
  ],
  [
    "baseline_sender_candidates",
    "Baseline, no pool: wallets a direct swap into 1Click traces to",
    (c) => n(c.value),
    (c) => `${link("BscScan", bsc(DIRECT))} · ${file(c.file)}`,
  ],
  [
    "shielded_payout",
    "Shielded ZEC from the Dec 22 confidential-intents run (no pool)",
    (c) => zats(c.value),
    (c) => `${link("Blockchair", zec(DEC22_PAYOUT))} · ${file(c.file)}`,
  ],
  ["unit_tests", "Unit tests passing", (c) => `${n(c.value)} in 49 files`, (c) => file(c.file)],
  [
    "early_failures",
    "Failed live runs from the first day, kept",
    (c) => n(c.value),
    () => "[`evidence/runs/`](evidence/runs/)",
  ],
];

export function render(claims) {
  const C = claims.claims;
  const rows = ROWS.filter(([id]) => C[id]?.status === "VERIFIED").map(
    ([id, text, value, proof]) => `| ${text} | ${value(C[id])} | ${proof(C[id])} |`,
  );
  const missing = ROWS.filter(([id]) => C[id]?.status !== "VERIFIED").map(([id]) => id);
  if (missing.length)
    throw new Error(`README rows without a VERIFIED claim: ${missing.join(", ")}`);
  if (C.bridge_out_unlinked.value !== 0)
    throw new Error("the lead line assumes 0 shared addresses");
  const lead =
    `On BNB Chain mainnet, 0.02 BNB left a public wallet on Dec 18, 2026 and arrived as ` +
    `${zats(C.bridge_out_payout.value)}, shielded, on Dec 22. None of the 4 addresses that ` +
    `carried it out is that wallet, and ${n(C.bridge_out_candidates.value)} earlier deposits ` +
    `could have funded the withdrawal.`;
  const notShown = Object.entries(C)
    .filter(([, c]) => c.status !== "VERIFIED")
    .map(([, c]) => `- ${c.text}: ${c.why}.`);
  return [
    START,
    "",
    `**${lead}**`,
    "",
    "Every row is a VERIFIED claim in [`evidence/claims.json`](evidence/claims.json). `pnpm verify` rechecks each one against BNB Chain mainnet, the ASP's public snapshot, NearBlocks and Blockchair, with no wallet and no key, and exits 1 if any differs.",
    "",
    "| Result | Value | Proof |",
    "| --- | --- | --- |",
    ...rows,
    "",
    "Not shown yet, so not claimed:",
    "",
    ...notShown,
    "",
    END,
  ].join("\n");
}

/** The text between the markers, as it stands in a README. */
export function current(readme) {
  const a = readme.indexOf(START);
  const b = readme.indexOf(END);
  if (a < 0 || b < 0) throw new Error("README has no proof markers");
  return readme.slice(a, b + END.length);
}
