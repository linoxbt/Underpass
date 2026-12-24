import {
  bridgeInQuote,
  swapOutcome,
  orchardRefundAddress,
  shieldedRefundAddress,
  type PayLink,
} from "@underpass/core";
import type { Address } from "viem";
import { network } from "../network";
import { getQuote, getStatus, OneClickError, submitDepositTx } from "../oneclick";
import { withTransferLock } from "../locks";
import { publicClient } from "./common";
import { sendShieldedZec, TransparentRefundNeeded, type ZcashSender } from "./in";

/**
 * Paying someone's pay link, on the payer's device. The payer needs no Underpass account:
 * this side quotes ZEC → exactly the link's BNB to the link's one-time address, with refunds
 * to the payer's own Zcash address, and sends the ZEC from NoirWallet or any Zcash wallet.
 * The payment is kept in this browser so a reload checks 1Click instead of paying again.
 */
export type LinkPayment = {
  to: string;
  wei: string;
  depositAddress: string;
  /** ZEC to send, in zatoshis. */
  amountIn: string;
  deadline?: string;
  quotedAt: number;
  /** When the wallet was asked to pay; set before it is. */
  askedAt?: number;
  zcashTx?: string;
};

const storeKey = (to: string) => `underpass/pay/${network.network}/${to.toLowerCase()}`;

/** Whether stored JSON has the shape of a payment; anything else is ignored. */
function isPayment(x: unknown): x is LinkPayment {
  if (!x || typeof x !== "object") return false;
  const p = x as Record<string, unknown>;
  return (
    typeof p.to === "string" &&
    typeof p.wei === "string" &&
    /^\d+$/.test(p.wei) &&
    typeof p.depositAddress === "string" &&
    typeof p.amountIn === "string" &&
    /^\d+$/.test(p.amountIn) &&
    typeof p.quotedAt === "number" &&
    (p.askedAt === undefined || typeof p.askedAt === "number") &&
    (p.zcashTx === undefined || typeof p.zcashTx === "string") &&
    (p.deadline === undefined || typeof p.deadline === "string")
  );
}

export function loadPayment(to: string): LinkPayment | null {
  try {
    const raw = localStorage.getItem(storeKey(to));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return isPayment(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function savePayment(p: LinkPayment): LinkPayment {
  localStorage.setItem(storeKey(p.to), JSON.stringify(p));
  return p;
}

export function forgetPayment(to: string): void {
  localStorage.removeItem(storeKey(to));
}

/** How long after a wallet request a payment counts as possibly sent. */
const IN_FLIGHT_MS = 20 * 60_000;
/** A quote with less than this left is not paid: the ZEC could arrive after its deadline. */
const MIN_LIFE_MS = 10 * 60_000;

export function paymentInFlight(p: LinkPayment, now = Date.now()): boolean {
  return Boolean(p.zcashTx) || (p.askedAt !== undefined && now - p.askedAt < IN_FLIGHT_MS);
}

/** Time past a quote's deadline after which a late deposit to it is refunded, not swapped. */
const EXPIRY_MARGIN_MS = 10 * 60_000;

/**
 * Whether an earlier payment from this browser can no longer reach the link: nothing was asked
 * of a wallet, or 1Click refunded or failed it, or its quote ran out with no deposit seen. A
 * shielded payment can take a while to show, so 20 minutes of silence alone is not enough.
 */
export async function earlierPaymentSettled(p: LinkPayment, now = Date.now()): Promise<boolean> {
  if (p.askedAt === undefined && !p.zcashTx) return true;
  const { status } = await getStatus(p.depositAddress);
  const outcome = swapOutcome(status);
  if (outcome === "refunded" || outcome === "failed") return true;
  if (outcome === "success" || status !== "PENDING_DEPOSIT") return false;
  const end = p.deadline ? Date.parse(p.deadline) : p.quotedAt + 60 * 60_000;
  return Number.isFinite(end) && now > end + EXPIRY_MARGIN_MS;
}

/** Whether the quote can still be paid now. */
export function quoteLive(p: LinkPayment, now = Date.now()): boolean {
  return !p.deadline || Date.parse(p.deadline) - now >= MIN_LIFE_MS;
}

/**
 * Where the link stands on BNB Chain: `open` until most of what it asks for sits on its
 * address; `paid` once it does; `collected` once its address has sent anything. Only the
 * receiver's device holds that key, and it sends only to move a payment into the pool or to
 * return what a closed link got, so either way the link takes no more. A few wei sent by
 * anyone don't make a link look paid.
 */
export async function linkState(to: string, wei: bigint): Promise<"open" | "paid" | "collected"> {
  const address = to as Address;
  const [nonce, balance] = await Promise.all([
    publicClient.getTransactionCount({ address }),
    publicClient.getBalance({ address }),
  ]);
  if (nonce > 0) return "collected";
  return balance * 2n >= wei ? "paid" : "open";
}

/** A fresh quote for the link, refunds to the payer's Zcash address. */
export async function quoteLink(
  link: PayLink,
  refund: Pick<ZcashSender, "shieldedAddress" | "transparentAddress">,
  allowTransparentRefund = false,
): Promise<LinkPayment> {
  if (link.network !== network.network)
    throw new Error(`This link is for ${link.network}; this site runs on ${network.network}.`);
  const before = loadPayment(link.to);
  if (before && paymentInFlight(before))
    throw new Error("You already paid this link from this browser. Don't pay it again.");
  if (before && !(await earlierPaymentSettled(before)))
    throw new Error(
      "Your earlier payment for this link may still arrive. Wait for it to land or be refunded before paying again.",
    );
  if ((await linkState(link.to, link.wei)) !== "open") {
    throw new Error("This link has been paid or closed.");
  }
  const transparent = refund.transparentAddress;
  const shielded = refund.shieldedAddress
    ? transparent
      ? shieldedRefundAddress(refund.shieldedAddress, network.network)
      : orchardRefundAddress(refund.shieldedAddress, network.network)
    : undefined;
  if (!shielded && !transparent) throw new Error("Connect a Zcash wallet first.");
  if (!shielded && !allowTransparentRefund) throw new TransparentRefundNeeded();
  const ask = (zcashRefundTo: string) =>
    getQuote(
      bridgeInQuote({
        dry: false,
        now: Date.now(),
        bnbOutWei: link.wei,
        oneTimeBscAddress: link.to,
        zcashRefundTo,
      }),
    );
  let q;
  try {
    q = await ask(shielded ?? (transparent as string));
  } catch (e) {
    const refundRefused = e instanceof OneClickError && /refund/i.test(e.message);
    if (!shielded || !refundRefused || !transparent) throw e;
    if (!allowTransparentRefund) throw new TransparentRefundNeeded();
    q = await ask(transparent);
  }
  if (!q.depositAddress) throw new Error("1Click returned no deposit address.");
  return savePayment({
    to: link.to,
    wei: link.wei.toString(),
    depositAddress: q.depositAddress,
    amountIn: q.amountIn.toString(),
    ...(q.deadline ? { deadline: q.deadline } : {}),
    quotedAt: Date.now(),
  });
}

/**
 * One approval in NoirWallet pays the quote from the shielded balance. One tab at a time per
 * link, and only if neither this browser nor anyone else has paid it already.
 */
export async function payWithWallet(p: LinkPayment, zcash: ZcashSender): Promise<LinkPayment> {
  return withTransferLock(`pay:${p.to.toLowerCase()}`, () => payOnce(p, zcash));
}

async function payOnce(p: LinkPayment, zcash: ZcashSender): Promise<LinkPayment> {
  // Another tab may have paid since this page loaded: the stored copy is the one to trust.
  const saved = loadPayment(p.to);
  if (paymentInFlight(p) || (saved && paymentInFlight(saved))) {
    throw new Error("This payment was already sent. Don't pay it again.");
  }
  if (!quoteLive(p)) throw new Error("This quote is about to expire. Get a new one.");
  if ((await linkState(p.to, BigInt(p.wei))) !== "open") {
    throw new Error("This link has been paid or closed.");
  }
  let asked = p;
  const txid = await sendShieldedZec(zcash, p.depositAddress, BigInt(p.amountIn), {
    mark: async () => {
      asked = savePayment({ ...p, askedAt: Date.now() });
      await Promise.resolve();
    },
    unmark: async () => {
      const rest = { ...asked };
      delete rest.askedAt;
      savePayment(rest);
      await Promise.resolve();
    },
  });
  await submitDepositTx(txid, p.depositAddress).catch(() => undefined);
  return savePayment({ ...asked, zcashTx: txid });
}

/** The payer says they paid from another Zcash wallet; the page stops offering to pay. */
export function markPaidElsewhere(p: LinkPayment): LinkPayment {
  return savePayment({ ...p, askedAt: Date.now() });
}

export type PaymentProgress =
  | { state: "waiting" }
  | { state: "swapping"; detail: string }
  | { state: "delivered"; bscTx?: string }
  | { state: "refunded" }
  | { state: "failed"; detail: string };

/** What 1Click says about the payment's deposit address. */
export async function paymentProgress(p: LinkPayment): Promise<PaymentProgress> {
  const s = await getStatus(p.depositAddress);
  switch (s.status) {
    case "PENDING_DEPOSIT":
      return { state: "waiting" };
    case "SUCCESS":
      return { state: "delivered", ...(s.payoutTxHash ? { bscTx: s.payoutTxHash } : {}) };
    case "REFUNDED":
      return { state: "refunded" };
    case "FAILED":
      return { state: "failed", detail: "1Click reported the swap failed; it refunds the ZEC." };
    case "INCOMPLETE_DEPOSIT":
      return {
        state: "failed",
        detail:
          "1Click got less ZEC than quoted. It refunds it after the deadline; don't pay again.",
      };
    default:
      return { state: "swapping", detail: s.status.toLowerCase().replaceAll("_", " ") };
  }
}
