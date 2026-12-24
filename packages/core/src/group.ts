import type { Network } from "./network";
import { decodePayLink, PayLinkError } from "./paylink";
import { getAddress, isAddress } from "viem";

/**
 * Pay a group: one shielded ZEC payment funds a private-shard account on NEAR, and each
 * person is then paid an exact amount on BNB Chain from that account by a signed intent.
 * No payee sees the payer's wallet, the one-time key, or the other payees: each payment
 * comes from a 1Click solver.
 */
export type GroupToken = "BNB" | "USDT";

/** What a Pocket spend pays out in: BNB or USDT on BNB Chain, or ZEC back to Zcash. */
export type PocketToken = GroupToken | "ZEC";

/** "skipped": an invoice someone else paid first, so nothing was sent to it. */
export type GroupPayeeStatus = "pending" | "sent" | "paid" | "skipped";

export type GroupPayee = {
  /** The payee's BNB Chain address, checksummed. */
  to: string;
  /** Exactly what they get, in the token's base units (18 decimals for both tokens). */
  amount: string;
  status: GroupPayeeStatus;
  /** Set when this person is an Underpass pay link: the BNB lands in their pool account. */
  invoice?: true;
  /**
   * What this payment is in, when it differs from the group's token. "ZEC" pays a shielded
   * Zcash address an exact amount of ZEC (zatoshis), as a Pocket spend back to Zcash does.
   */
  token?: PocketToken;
  /** A Pocket spend into the pool: `to` is the one-time address of the user's own pay link. */
  pool?: true;
  /** The payout quote's deposit address, saved before anything is signed. */
  depositAddress?: string;
  quotedAt?: number;
  /** The payout quote's deadline: an intent signed for it can land until then. */
  quoteDeadline?: string;
  /** Set once the funding intent was submitted. */
  intentHash?: string;
  /** ZEC the payout took from the private account. */
  zecIn?: string;
  attempts?: number;
  /** The payout transaction on BNB Chain, once 1Click reports it. */
  payoutTx?: string;
  /** The confidentiality 1Click's status reports for this payout's quote. */
  confidentiality?: string;
  /** Set when the user cancelled this payment before anything was signed (status "skipped"). */
  cancelled?: true;
  /**
   * The ZEC (zatoshi) this payment cost when it was planned: its quote when the group was
   * funded, or when the Pocket spend was added. A live quote that costs more than this plus
   * the tolerance is not signed; it waits for the rate.
   */
  quotedIn?: string;
  /** Epoch ms a live quote first came in over its limit; the payment waits from then. */
  floorSince?: number;
};

/** The leftover ZEC going back to the payer's shielded address, tracked like a payee. */
export type GroupRest = {
  amount: string;
  depositAddress?: string;
  quotedAt?: number;
  quoteDeadline?: string;
  intentHash?: string;
  status: GroupPayeeStatus;
  /** Returns 1Click refunded; the return is quoted again up to a limit. */
  attempts?: number;
};

export const MAX_GROUP_PAYEES = 20;

/** ZEC paid in above what the payouts cost today, for the rate to move before they go. */
export const GROUP_MARGIN_BPS = 300n;

/** The same when payments are spread out: they take longer, so the rate can move further. */
export const GROUP_SPREAD_MARGIN_BPS = 500n;

/** No single payee gets more than this; a typo fails instead of paying it. */
export const GROUP_MAX_AMOUNT: Record<GroupToken, bigint> = {
  BNB: 10n * 10n ** 18n,
  USDT: 5_000n * 10n ** 18n,
};

/**
 * Payments sent back to back can be read as one list: they leave the same solver contract
 * minutes apart. Spread out, each person waits a random time after the one before, so other
 * people's payouts from that contract can fall in between.
 */
export const GROUP_GAP = { minMs: 5 * 60_000, maxMs: 30 * 60_000 } as const;

/** When the next person may be paid: a uniform draw in the gap. `random01` is in [0, 1). */
export function pickGroupGap(now: number, random01: number): number {
  if (!(random01 >= 0 && random01 < 1)) throw new RangeError("random01 must be in [0, 1)");
  return now + GROUP_GAP.minMs + Math.floor(random01 * (GROUP_GAP.maxMs - GROUP_GAP.minMs));
}

/** The shortest and longest the gaps of a spread-out group add up to, in ms. */
export function groupSpreadRange(people: number): { minMs: number; maxMs: number } {
  return { minMs: people * GROUP_GAP.minMs, maxMs: people * GROUP_GAP.maxMs };
}

export class GroupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GroupError";
  }
}

/**
 * Checks a group and returns it ready to store: 1 to {@link MAX_GROUP_PAYEES} people, each a
 * valid BNB Chain address that appears once, each paid more than zero and at most the token's
 * {@link GROUP_MAX_AMOUNT}.
 */
export function checkGroup(
  payees: readonly { to: string; amount: bigint; invoice?: boolean }[],
  token: GroupToken = "BNB",
): GroupPayee[] {
  if (payees.length === 0) throw new GroupError("Add at least one person to pay.");
  if (payees.length > MAX_GROUP_PAYEES) {
    throw new GroupError(`Pay at most ${String(MAX_GROUP_PAYEES)} people at once.`);
  }
  const seen = new Set<string>();
  return payees.map((p, i) => {
    const n = String(i + 1);
    const raw = p.to.trim();
    if (!isAddress(raw, { strict: false })) {
      throw new GroupError(`Person ${n}: that is not a BNB Chain address.`);
    }
    // A mixed-case address must carry a valid checksum, as a wallet would show it.
    if (raw !== raw.toLowerCase() && raw.slice(2) !== raw.slice(2).toUpperCase()) {
      if (!isAddress(raw)) throw new GroupError(`Person ${n}: the address has a typo.`);
    }
    const to = getAddress(raw);
    if (seen.has(to)) throw new GroupError(`Person ${n} is already in the list.`);
    seen.add(to);
    if (p.amount <= 0n) throw new GroupError(`Person ${n}: enter an amount.`);
    if (p.amount > GROUP_MAX_AMOUNT[token]) {
      throw new GroupError(`Person ${n}: that amount is too large.`);
    }
    return {
      to,
      amount: p.amount.toString(),
      status: "pending",
      ...(p.invoice ? { invoice: true as const } : {}),
    };
  });
}

/** What to pay into the private account: the payouts' cost today, plus the margin, rounded up. */
export function groupFundAmount(payoutsZat: bigint, marginBps = GROUP_MARGIN_BPS): bigint {
  return (payoutsZat * (10_000n + marginBps) + 9_999n) / 10_000n;
}

/** Most lines read from a pasted list; the group's own limit is checked after. */
const PAY_LIST_MAX_LINES = 200;

/**
 * Reads a pasted list, one person per line: an address (or pay link), then the amount, split
 * by a comma, semicolon, tab or space, as a spreadsheet copies it. A line whose amount isn't a
 * plain number says so instead of guessing: "1,000" could mean one or one thousand.
 */
export function parsePayList(text: string): { to: string; amount: string; bad?: string }[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, PAY_LIST_MAX_LINES)
    .map((line) => {
      const [, to = "", rest = ""] = /^([^\s,;]+)[\s,;]*(.*)$/.exec(line) ?? [];
      const amount = rest.replace(/\s*(USDT|BNB)$/i, "").trim();
      if (amount === "" || /^(\d+\.?\d*|\.\d+)$/.test(amount)) return { to, amount };
      return { to, amount: "", bad: `"${amount.slice(0, 20)}" isn't a plain amount` };
    });
}

/** The next person to work on: the first not yet paid or skipped, or -1 when everyone is done. */
export function nextGroupPayee(group: readonly GroupPayee[]): number {
  return group.findIndex((p) => p.status !== "paid" && p.status !== "skipped");
}

/**
 * Reads an Underpass pay link pasted where an address goes: the invoice's one-time address
 * and the exact BNB it asks for. Returns null for text that isn't a link, and throws a
 * PayLinkError for a link that is damaged or for the other network.
 */
export function readInvoice(
  text: string,
  network: Network,
  minWei: bigint,
): { to: `0x${string}`; amount: bigint } | null {
  const hash = text.trim().indexOf("#");
  if (hash === -1) return null;
  const link = decodePayLink(text.trim().slice(hash), minWei);
  if (link.network !== network) {
    throw new PayLinkError(`This invoice is for ${link.network}; this site runs on ${network}.`);
  }
  return { to: link.to, amount: link.wei };
}

/** Returns a copy of the group with one person's record changed. */
export function updatePayee(
  group: readonly GroupPayee[],
  i: number,
  change: Partial<GroupPayee>,
): GroupPayee[] {
  return group.map((p, j) => (j === i ? { ...p, ...change } : p));
}

/** The total the group is paid, in the token's base units. */
export function groupTotal(group: readonly Pick<GroupPayee, "amount">[]): bigint {
  return group.reduce((sum, p) => sum + BigInt(p.amount), 0n);
}
