import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  verifyQuoteSignature,
  type OneClickQuoteResponse,
} from "@defuse-protocol/one-click-sdk-typescript";
import {
  checkExitRecipient,
  checkPayoutIntent,
  checkQuote,
  checkWithdrawQuote,
  shieldedPayoutAddress,
  unifiedReceiverKinds,
  type CommittedWithdrawQuote,
  type QuoteBody,
} from "@underpass/core";

/**
 * Runs the frozen refusal set (evidence/frozen/refusals.json) through the same checks the app
 * runs before it pays, signs or sends anything, and writes the result to evidence/runs.
 * Usage: pnpm refusals                      the set as frozen
 *        pnpm refusals --without-signature  the same, with 1Click's signature check switched off,
 *                                           to count the tampered quotes only the signature catches
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const SET = "evidence/frozen/refusals.json";
const NO_SIGNATURE = process.argv.includes("--without-signature");

type Case = {
  id: string;
  kind: string;
  expect: "accept" | "refuse";
  why: string;
  reason?: string;
  input: Record<string, unknown>;
};

/** Runs one case; returns "accept" or the reason the check refused. */
function run(c: Case): { got: "accept" | "refuse"; detail: string } {
  const i = c.input;
  try {
    switch (c.kind) {
      case "zcash-payout": {
        const out = shieldedPayoutAddress(i.address as string, "mainnet");
        if (i.mustBeShieldedOnly && unifiedReceiverKinds(out, "mainnet").transparent)
          return { got: "accept", detail: "paid with a transparent receiver still in it" };
        return { got: "accept", detail: "paid shielded" };
      }
      case "exit-recipient": {
        const r = checkExitRecipient(
          i.input as string,
          i.known as Parameters<typeof checkExitRecipient>[1],
        );
        if (!r.ok) return { got: "refuse", detail: r.reason };
        if (i.mustWarn && !r.warning) return { got: "accept", detail: "accepted with no warning" };
        return { got: "accept", detail: r.warning ?? "accepted" };
      }
      case "oneclick-quote": {
        const raw = i.response as OneClickQuoteResponse;
        let signed = NO_SIGNATURE;
        if (!NO_SIGNATURE)
          try {
            signed = verifyQuoteSignature(raw);
          } catch {
            signed = false;
          }
        if (!signed)
          return { got: "refuse", detail: "1Click's signature does not match the quote" };
        checkQuote(raw, i.sent as QuoteBody, Date.parse("2026-12-18T00:00:00Z"));
        return { got: "accept", detail: "signed and matches the request" };
      }
      case "payout-intent": {
        const e = i.expect as {
          signerId: string;
          depositAddress: string;
          maxAmount: string;
          now: number;
        };
        checkPayoutIntent(i.payload as string, { ...e, maxAmount: BigInt(e.maxAmount) });
        return { got: "accept", detail: "one ZEC transfer to the quote, within the amount" };
      }
      case "relayer-withdraw-quote": {
        const e = i.expect as Record<string, string | number>;
        checkWithdrawQuote(i.quote as CommittedWithdrawQuote, {
          noteValue: BigInt(e.noteValue as string),
          amount: BigInt(e.amount as string),
          recipient: e.recipient as string,
          asset: e.asset as string,
          now: e.now as number,
          minLifeMs: e.minLifeMs as number,
        });
        return { got: "accept", detail: "fits the note and pays the recipient" };
      }
      default:
        throw new Error(`unknown kind ${c.kind}`);
    }
  } catch (e) {
    return { got: "refuse", detail: (e as Error).message };
  }
}

const bytes = readFileSync(join(ROOT, SET));
const set = JSON.parse(bytes.toString("utf8")) as { cases: Case[] };
const rows = set.cases.map((c) => {
  const r = run(c);
  // A refusal counts only if it came from the check meant to catch it.
  const rightReason =
    !c.reason || c.expect !== "refuse" || r.detail.toLowerCase().includes(c.reason.toLowerCase());
  const ok = r.got === c.expect && rightReason;
  return { id: c.id, kind: c.kind, expect: c.expect, got: r.got, ok, detail: r.detail, why: c.why };
});

const passed = rows.filter((r) => r.ok).length;
const refusedRight = rows.filter((r) => r.ok && r.expect === "refuse").length;
const acceptedRight = rows.filter((r) => r.ok && r.expect === "accept").length;
// Bad inputs that got through: the number that matters with a check switched off.
const slippedThrough = rows
  .filter((r) => r.expect === "refuse" && r.got === "accept")
  .map((r) => r.id);
const at = new Date().toISOString();
const result = passed === rows.length ? "PASS" : "FAIL";
const label = NO_SIGNATURE ? "refusals-without-signature" : "refusals";
/** The commit this run tested, and whether the working tree had changes on top of it. */
function gitState(): { commit: string | null; dirty?: boolean } {
  try {
    const commit = execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim();
    const dirty = execSync("git status --porcelain", { cwd: ROOT }).toString().trim() !== "";
    return { commit, dirty };
  } catch {
    return { commit: null };
  }
}

const record = {
  gate: label,
  ...gitState(),
  ...(NO_SIGNATURE && {
    note: "Ablation: the same set with 1Click's quote signature check off. Cases that now pass the checks are the ones only the signature stops.",
  }),
  at,
  result,
  command: NO_SIGNATURE ? "pnpm refusals --without-signature" : "pnpm refusals",
  set: SET,
  setSha256: createHash("sha256").update(bytes).digest("hex"),
  total: {
    cases: rows.length,
    passed,
    refusedRight,
    acceptedRight,
    slippedThrough: slippedThrough.length,
  },
  slippedThrough,
  byKind: Object.fromEntries(
    [...new Set(rows.map((r) => r.kind))].map((k) => {
      const of = rows.filter((r) => r.kind === k);
      return [k, `${String(of.filter((r) => r.ok).length)}/${String(of.length)}`];
    }),
  ),
  cases: rows,
};
const dir = join(ROOT, "evidence/runs");
mkdirSync(dir, { recursive: true });
const file = `evidence/runs/${at.replace(/[:.]/g, "-")}-${label}-${result}.json`;
writeFileSync(join(ROOT, file), `${JSON.stringify(record, null, 2)}\n`);

for (const r of rows)
  console.log(`${r.ok ? "ok  " : "BAD "} ${r.expect.padEnd(6)} ${r.id.padEnd(30)} ${r.detail}`);
console.log(
  `\n${String(passed)}/${String(rows.length)} as expected: ${String(refusedRight)} refused, ${String(acceptedRight)} accepted. ${file}`,
);
process.exit(result === "PASS" ? 0 : 1);
