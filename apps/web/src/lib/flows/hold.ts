import {
  checkPayoutIntent,
  encodeErc191Signature,
  type QuoteBody,
  ZEC_PAYOUT_FEE_ZAT,
} from "@underpass/core";
import { oneTimeAccount, type OneTimeKey } from "../keys";
import { generatePayoutIntent, getQuote, submitPayoutIntent } from "../oneclick";

/** A payout that fails this many times stops and asks the user, rather than looping. */
export const MAX_PAYOUT_ATTEMPTS = 3;

/** 1Click statuses that mean a payout's funding intent has landed and is being worked on. */
export const IN_FLIGHT: ReadonlySet<string> = new Set([
  "KNOWN_DEPOSIT_TX",
  "INCOMPLETE_DEPOSIT",
  "PROCESSING",
]);

/** A uniform draw in [0, 1) from the browser's cryptographic source. */
export function secureRandom01(): number {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return (n ?? 0) / 2 ** 32;
}

export type HeldPayout = { depositAddress: string; intentHash: string; amountOut: bigint };

/**
 * Spends ZEC held in a Confidential Intents account with one intent signed by the one-time
 * key: quote, record the quote's deposit address (so a reload tracks it instead of paying
 * twice), check the intent 1Click built, then sign and submit it.
 */
export async function sendHeldZec(opts: {
  key: OneTimeKey;
  account: string;
  amount: bigint;
  attempts: number;
  quote: QuoteBody;
  /** Saves the deposit address before anything is signed. */
  onQuoted: (depositAddress: string) => Promise<void>;
}): Promise<HeldPayout> {
  const { key, account, amount, attempts } = opts;
  if (attempts >= MAX_PAYOUT_ATTEMPTS) {
    throw new Error(
      `The payout failed ${String(attempts)} times. The ZEC is still in the private account ` +
        `${account}; retry later.`,
    );
  }
  if (amount <= ZEC_PAYOUT_FEE_ZAT) throw new Error("The held ZEC does not cover 1Click's fee.");

  const q = await getQuote(opts.quote);
  if (!q.depositAddress) throw new Error("1Click returned no deposit address for the payout.");
  await opts.onQuoted(q.depositAddress);

  const payload = await generatePayoutIntent(q.depositAddress, account);
  checkPayoutIntent(payload, {
    signerId: account,
    depositAddress: q.depositAddress,
    maxAmount: amount,
    now: Date.now(),
  });
  const signature = await oneTimeAccount(key).signMessage({ message: payload });
  const intentHash = await submitPayoutIntent(payload, encodeErc191Signature(signature));
  return { depositAddress: q.depositAddress, intentHash, amountOut: q.amountOut };
}
