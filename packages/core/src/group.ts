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
  /** Set once the funding intent was submitted. */
  intentHash?: string;
  /** ZEC the payout took from the private account. */
  zecIn?: string;
  attempts?: number;
  /** The payout transaction on BNB Chain, once 1Click reports it. */
  payoutTx?: string;
  /** Set when the user cancelled this payment before anything was signed (status "skipped"). */
  cancelled?: true;
  /**
   * Not paid before this time (ms). Each payout after the first waits a random gap, drawn once,
   * so the payouts of one group don't land on BNB Chain together for an observer to group.
   */
  notBefore?: number;
};

/** The leftover ZEC going back to the payer's shielded address, tracked like a payee. */
export type GroupRest = {
  amount: string;
  depositAddress?: string;
  quotedAt?: number;
  intentHash?: string;
  status: GroupPayeeStatus;
  /** Returns 1Click refunded; the return is quoted again up to a limit. */
  attempts?: number;
};

export const MAX_GROUP_PAYEES = 5;

/** ZEC paid in above what the payouts cost today, for the rate to move before they go. */
export const GROUP_MARGIN_BPS = 300n;

/** No single payee gets more than this; a typo fails instead of paying it. */
export const GROUP_MAX_AMOUNT = 10n * 10n ** 18n;

export class GroupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GroupError";
  }
}

/**
 * Checks a group and returns it ready to store: 1 to 5 people, each a valid BNB Chain address
 * that appears once, each paid more than zero and at most {@link GROUP_MAX_AMOUNT}.
 */
export function checkGroup(
  payees: readonly { to: string; amount: bigint; invoice?: boolean }[],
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
    if (p.amount > GROUP_MAX_AMOUNT) throw new GroupError(`Person ${n}: that amount is too large.`);
    return {
      to,
      amount: p.amount.toString(),
      status: "pending",
      ...(p.invoice ? { invoice: true as const } : {}),
    };
  });
}

/** What to pay into the private account: the payouts' cost today, plus the margin, rounded up. */
export function groupFundAmount(payoutsZat: bigint): bigint {
  return (payoutsZat * (10_000n + GROUP_MARGIN_BPS) + 9_999n) / 10_000n;
}

/** The next person to work on: the first not yet paid or skipped, or -1 when everyone is done. */
/** The random gap before each payout after the first: 10 to 90 minutes. */
export const GROUP_GAP_MIN_MS = 10 * 60_000;
export const GROUP_GAP_MAX_MS = 90 * 60_000;

/** A gap drawn from `random01` in [0, 1): uniform between the two bounds. */
export function groupGapMs(random01: number): number {
  if (!(random01 >= 0 && random01 < 1)) throw new RangeError("random01 must be in [0, 1)");
  return Math.floor(GROUP_GAP_MIN_MS + random01 * (GROUP_GAP_MAX_MS - GROUP_GAP_MIN_MS));
}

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
