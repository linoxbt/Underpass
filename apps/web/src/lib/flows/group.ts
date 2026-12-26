import {
  applyEvent,
  bridgeInHoldQuote,
  checkGroup,
  GroupError,
  checkPayoutIntent,
  confidentialAccountId,
  createTransfer,
  encodeErc191Signature,
  GROUP_GAP,
  GROUP_MARGIN_BPS,
  GROUP_SPREAD_MARGIN_BPS,
  groupFundAmount,
  groupPayoutQuote,
  holdPayoutQuote,
  privateDepositQuote,
  newTransferId,
  nextGroupPayee,
  orchardRefundAddress,
  pickGroupGap,
  shieldedRefundAddress,
  swapOutcome,
  ZEC_PAYOUT_FEE_ZAT,
  zatsToZecString,
  type GroupPayee,
  type GroupRest,
  type GroupToken,
  type InTransfer,
  type PocketToken,
  type QuoteBody,
} from "@underpass/core";
import { readHeldZec } from "../confidential";
import { newOneTimeKey, oneTimeAccount, type OneTimeKey } from "../keys";
import { network } from "../network";
import {
  amountTooLow,
  generatePayoutIntent,
  getQuote,
  getStatus,
  submitPayoutIntent,
} from "../oneclick";
import { withTransferLock } from "../locks";
import {
  loadOneTimeKey,
  loadTransfer,
  loadTransfers,
  saveOneTimeKey,
  saveTransfer,
} from "../transfers";
import { exitKnown } from "./exit";
import { errorMessage, MINUTE, SECOND, type Advance } from "./common";
import {
  holdFloorApplies,
  holdOutFloor,
  HOLD_LATE_FLOOR_BPS,
  HOLD_OUT_FLOOR_BPS,
  IN_FLIGHT,
  MAX_PAYOUT_ATTEMPTS,
  payoutMaySettle,
  quoteEnd,
  secureRandom01,
} from "./hold";
import {
  createPayLink,
  HOLD_IN_FLOOR_BPS,
  TransparentRefundNeeded,
  type InContext,
  type ZcashSender,
} from "./in";
import { linkState } from "./pay";
import { env } from "../env";

/** Whether this site can pay a group: it needs NEAR's private shard, as the hold does. */
export const groupPayAvailable = env.NEXT_PUBLIC_ENABLE_HOLD;

export type GroupInput = {
  /** People to pay; an invoice is an Underpass pay link, paid into its owner's pool account. */
  payees: { to: string; amount: bigint; invoice?: boolean }[];
  token: GroupToken;
  /** Leave a random time between people, so the payments don't go out as a batch. */
  spread?: boolean;
  /** Where refunds and leftover ZEC go: NoirWallet's address or a pasted one. */
  zcash: Pick<ZcashSender, "shieldedAddress" | "transparentAddress">;
  allowTransparentRefund?: boolean;
};

/**
 * Refuses paying an address that would link the payment to this browser's other transfers:
 * one of its own one-time addresses, or a Privacy Pools contract. Invoices are other people's
 * one-time addresses, so they pass.
 */
async function refuseLinkedRecipients(
  ctx: InContext,
  payees: readonly { to: string; invoice?: boolean | true }[],
): Promise<void> {
  const known = exitKnown(await loadTransfers(ctx.vault));
  const own = new Set(known.oneTimeAddresses.map((a) => a.toLowerCase()));
  const contracts = new Set(known.contracts.map((a) => a.toLowerCase()));
  for (const p of payees) {
    const to = p.to.toLowerCase();
    if (contracts.has(to)) throw new GroupError("That is a Privacy Pools contract, not a wallet.");
    if (!p.invoice && own.has(to)) {
      throw new GroupError(
        "That is one of this browser's one-time addresses. Paying it links this payment to that transfer.",
      );
    }
  }
}

/** Requests to 1Click open at once; a longer list goes in turns, under the site's limit. */
const AT_ONCE = 10;

/** Runs `job` over `items`, {@link AT_ONCE} at a time, and says how each one ended. */
async function inTurns<T, R>(
  items: readonly T[],
  job: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array<PromiseSettledResult<R>>(items.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < items.length; i = next++) {
      try {
        out[i] = { status: "fulfilled", value: await job(items[i] as T) };
      } catch (reason) {
        out[i] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, items.length) }, worker));
  return out;
}

/**
 * What a group costs today, in zatoshis: each person's exact payout, quoted from a
 * private-shard account, plus the margin. Quotes nothing that can be paid. Two people paid
 * the same amount cost the same, so each different amount is quoted once.
 */
export async function quoteGroup(
  input: Pick<GroupInput, "payees" | "token" | "spread">,
): Promise<{ perPerson: bigint[]; total: bigint }> {
  const group = checkGroup(input.payees, input.token);
  // Any account id works for a dry quote; the real one comes from the transfer's own key.
  const account = confidentialAccountId(newOneTimeKey().address);
  const byAmount = new Map(group.map((p) => [p.amount, p.to]));
  const asks = [...byAmount];
  const cost = new Map<string, bigint>();
  const answers = await inTurns(asks, async ([amount, recipient]) => {
    const q = await getQuote(
      groupPayoutQuote({
        dry: true,
        now: Date.now(),
        amountOut: BigInt(amount),
        token: input.token,
        account,
        recipient,
      }),
    );
    cost.set(amount, q.amountIn);
  });
  for (const r of answers) if (r.status === "rejected") throw r.reason;
  const perPerson = group.map((p) => cost.get(p.amount) ?? 0n);
  const sum = perPerson.reduce((a, b) => a + b, 0n);
  return {
    perPerson,
    total: groupFundAmount(sum, input.spread ? GROUP_SPREAD_MARGIN_BPS : GROUP_MARGIN_BPS),
  };
}

/**
 * The most ZEC a payment planned at `planned` zatoshis may cost before it waits for the rate:
 * the plan plus the tolerance a held release gets (3%), or the wider one (15%) once it has
 * waited a day. A quote above it is never signed on its own.
 */
export function costCeiling(planned: bigint, late = false): bigint {
  const bps = late ? HOLD_LATE_FLOOR_BPS : HOLD_IN_FLOOR_BPS;
  return planned + (planned * bps) / 10_000n;
}

/** What paying `amount` of `token` to `to` from a private account costs today, in zatoshis. */
async function costToday(to: string, amount: bigint, token: GroupToken): Promise<bigint> {
  const q = await getQuote(
    groupPayoutQuote({
      dry: true,
      now: Date.now(),
      amountOut: amount,
      token,
      account: confidentialAccountId(newOneTimeKey().address),
      recipient: to,
    }),
  );
  return q.amountIn;
}

/**
 * Invoices are pay links: they take BNB, and each one is paid once. One that already holds
 * BNB, or whose owner has moved it on, is refused before anything is quoted.
 */
async function checkInvoices(group: readonly GroupPayee[], token: GroupToken): Promise<void> {
  const invoices = group.map((p, i) => ({ p, n: i + 1 })).filter(({ p }) => p.invoice);
  if (invoices.length === 0) return;
  if (token !== "BNB") throw new GroupError("Invoices are paid in BNB.");
  const states = await Promise.all(invoices.map(({ p }) => linkState(p.to, BigInt(p.amount))));
  states.forEach((s, j) => {
    if (s !== "open") throw new GroupError(`Invoice ${String(invoices[j]?.n)} is already paid.`);
  });
}

/**
 * Starts paying a group: quotes one shielded payment into a fresh private-shard account and
 * records each person. The payer then sends the ZEC once, as for a bridge in; the app pays
 * everyone from the account as soon as it lands.
 */
export async function startGroupPay(ctx: InContext, input: GroupInput): Promise<InTransfer> {
  if (!groupPayAvailable) throw new Error("Paying a group needs NEAR's private shard.");
  const group = checkGroup(input.payees, input.token);
  await refuseLinkedRecipients(ctx, group);
  await checkInvoices(group, input.token);
  const refunds = refundAddresses(input);
  const { perPerson, total } = await quoteGroup(input);
  // Each person's cost today is kept, so a payout quoted far above it later isn't signed.
  const planned = group.map((p, i) => {
    const cost = perPerson[i];
    return cost && cost > 0n ? { ...p, quotedIn: cost.toString() } : p;
  });
  return fundPrivateAccount(ctx, total, refunds, input.allowTransparentRefund, {
    group: planned,
    groupToken: input.token,
    ...(input.spread ? { groupSpread: true } : {}),
  });
}

/** Where refunds go: NoirWallet's shielded address, or a transparent one if the user allows. */
function refundAddresses(input: Pick<GroupInput, "zcash" | "allowTransparentRefund">): {
  shielded?: string;
  transparent?: string;
} {
  const transparent = input.zcash.transparentAddress;
  const shielded = input.zcash.shieldedAddress
    ? transparent
      ? shieldedRefundAddress(input.zcash.shieldedAddress, network.network)
      : orchardRefundAddress(input.zcash.shieldedAddress, network.network)
    : undefined;
  if (!shielded && !transparent) throw new Error("Connect a Zcash wallet first.");
  if (!shielded && !input.allowTransparentRefund) throw new TransparentRefundNeeded();
  return { ...(shielded ? { shielded } : {}), ...(transparent ? { transparent } : {}) };
}

/**
 * Quotes one shielded payment of `total` zatoshis into a fresh private-shard account and
 * records the transfer. The payer then sends the ZEC once, as for a bridge in.
 */
async function fundPrivateAccount(
  ctx: InContext,
  total: bigint,
  refunds: { shielded?: string; transparent?: string },
  allowTransparentRefund: boolean | undefined,
  facts: Partial<InTransfer["facts"]>,
): Promise<InTransfer> {
  const { shielded, transparent } = refunds;
  const id = newTransferId();
  const key: OneTimeKey = newOneTimeKey();
  const account = confidentialAccountId(key.address);
  let q;
  if (shielded) {
    // A refund goes into the new account, not to the payer's shielded address: 1Click's
    // status for this payment then names nothing the payer uses again. Underpass
    // sends a refund on to the shielded address from there.
    q = await getQuote(
      privateDepositQuote({ dry: false, now: Date.now(), amountZec: total, account }),
    );
  } else {
    // Transparent only, with the payer's consent: the refund goes back to that address, as
    // nothing shielded could take what is left.
    if (!allowTransparentRefund || !transparent) throw new TransparentRefundNeeded();
    q = await getQuote(
      bridgeInHoldQuote({
        dry: false,
        now: Date.now(),
        amountZec: total,
        account,
        zcashRefundTo: transparent,
      }),
    );
  }
  if (!q.depositAddress) throw new Error("1Click returned no deposit address.");

  await saveOneTimeKey(ctx.vault, id, key);
  let t = createTransfer("in", network.network, id, Date.now(), {
    ...facts,
    holdAccount: account,
    // Leftover ZEC goes back only to a shielded address; a transparent one would show it.
    ...(shielded ? { groupRestTo: shielded, refundToAccount: true } : {}),
  });
  t = applyEvent(t, "quote_accepted", Date.now(), {
    facts: {
      oneClickDepositAddress: q.depositAddress,
      amountIn: q.amountIn.toString(),
      ...(q.deadline ? { oneClickDeadline: q.deadline } : {}),
    },
  });
  await saveTransfer(ctx.vault, t);
  return t;
}

/**
 * Smallest Pocket: more than the least leftover Underpass sends back, so an unspent Pocket
 * can always be emptied to Zcash.
 */
export const POCKET_MIN_ZAT = 200_000n;

/**
 * Fills a Pocket: one shielded payment of `amountZec` zatoshis into a private-shard account
 * that only this device's one-time key can spend. Nothing leaves it until the user spends.
 */
export async function startPocket(
  ctx: InContext,
  input: { amountZec: bigint } & Pick<GroupInput, "zcash" | "allowTransparentRefund">,
): Promise<InTransfer> {
  if (!groupPayAvailable) throw new Error("A Pocket needs NEAR's private shard.");
  if (input.amountZec < POCKET_MIN_ZAT) {
    throw new GroupError(`A Pocket holds at least ${zatsToZecString(POCKET_MIN_ZAT)} ZEC.`);
  }
  const refunds = refundAddresses(input);
  // Emptying the Pocket sends what is left back here, so it has to be shielded.
  if (!refunds.shielded) throw new GroupError("A Pocket needs a shielded Zcash address.");
  return fundPrivateAccount(ctx, input.amountZec, refunds, input.allowTransparentRefund, {
    pocket: true,
    group: [],
    groupToken: "BNB",
  });
}

export type PocketSpend =
  | { kind: "person"; to: string; amount: bigint; token: GroupToken }
  | { kind: "zcash"; to: string; amount: bigint }
  | { kind: "pool"; depositWei: bigint };

/**
 * Adds a spend to an open Pocket; the runner pays it from the private account next. A spend
 * into the pool makes the user's own pay link here and pays it, so the BNB becomes a fresh
 * note of theirs. Runs under the transfer's lock so it can't race the runner.
 */
export async function addPocketSpend(
  ctx: InContext,
  id: string,
  spend: PocketSpend,
): Promise<{ pocket: InTransfer; link?: InTransfer }> {
  return withTransferLock(id, async () => {
    const t = await loadTransfer(ctx.vault, id);
    if (t?.direction !== "in" || !t.facts.pocket || t.step !== "pocket") {
      throw new Error("This Pocket isn't open.");
    }
    if (t.facts.pocketClosing) throw new Error("This Pocket is being emptied.");
    const group = t.facts.group ?? [];
    if (group.some((p) => p.status !== "paid" && p.status !== "skipped")) {
      throw new GroupError("Wait for the last spend to finish.");
    }
    let next: GroupPayee;
    let link: InTransfer | undefined;
    if (spend.kind === "pool") {
      link = await createPayLink(ctx, { depositWei: spend.depositWei, pocketOf: id });
      const to = link.facts.oneTimeBscAddress as string;
      const amount = link.facts.amountOut as string;
      next = {
        to,
        amount,
        status: "pending",
        invoice: true,
        pool: true,
        token: "BNB",
        quotedIn: (await costToday(to, BigInt(amount), "BNB")).toString(),
      };
    } else if (spend.kind === "zcash") {
      const to = orchardRefundAddress(spend.to, network.network);
      if (spend.amount <= ZEC_PAYOUT_FEE_ZAT) throw new GroupError("That is less than the fee.");
      next = { to, amount: spend.amount.toString(), status: "pending", token: "ZEC" };
    } else {
      const [checked] = checkGroup([{ to: spend.to, amount: spend.amount }], spend.token);
      if (!checked) throw new GroupError("Add someone to pay.");
      await refuseLinkedRecipients(ctx, [checked]);
      const cost = await costToday(checked.to, BigInt(checked.amount), spend.token);
      next = { ...checked, token: spend.token, quotedIn: cost.toString() };
    }
    const facts = { ...t.facts, group: [...group, next] };
    // A spend of one's own goes now, whatever the last list from this Pocket did.
    delete facts.groupSpread;
    delete facts.groupNextAt;
    const saved: InTransfer = { ...t, facts, updatedAt: Date.now() };
    await saveTransfer(ctx.vault, saved);
    return link ? { pocket: saved, link } : { pocket: saved };
  });
}

/**
 * Pays a list from an open Pocket: the ZEC is already on the private shard, so nothing waits
 * for Zcash and everyone is paid at once, or at random times with `spread`. `perPerson` is what
 * each one cost when the user saw the price; it becomes the plan no payment goes far above.
 */
export async function payFromPocket(
  ctx: InContext,
  id: string,
  input: Pick<GroupInput, "payees" | "token" | "spread"> & { perPerson?: readonly bigint[] },
): Promise<InTransfer> {
  const added = checkGroup(input.payees, input.token);
  await refuseLinkedRecipients(ctx, added);
  await checkInvoices(added, input.token);
  const perPerson =
    input.perPerson?.length === added.length && input.perPerson.every((z) => z > 0n)
      ? input.perPerson
      : (await quoteGroup(input)).perPerson;
  return withTransferLock(id, async () => {
    const t = await loadTransfer(ctx.vault, id);
    if (t?.direction !== "in" || !t.facts.pocket || t.step !== "pocket") {
      throw new Error("This Pocket isn't open.");
    }
    if (t.facts.pocketClosing) throw new Error("This Pocket is being emptied.");
    const group = t.facts.group ?? [];
    if (nextGroupPayee(group) !== -1) throw new GroupError("Wait for the last spend to finish.");
    const next = added.map((p, i): GroupPayee => ({
      ...p,
      token: input.token,
      quotedIn: (perPerson[i] ?? 0n).toString(),
    }));
    const facts = { ...t.facts, group: [...group, ...next] };
    delete facts.groupNextAt;
    if (input.spread) facts.groupSpread = true;
    else delete facts.groupSpread;
    const saved: InTransfer = { ...t, facts, updatedAt: Date.now() };
    await saveTransfer(ctx.vault, saved);
    return saved;
  });
}

/**
 * Whether a payment can be cancelled: nothing was signed for it, and no quote of it could
 * still settle. Once its intent is out, 1Click either pays it or refunds it.
 */
export function canCancelPayment(p: GroupPayee, now = Date.now()): boolean {
  return (
    p.status === "pending" &&
    !p.intentHash &&
    (!p.depositAddress || !payoutMaySettle(p.quotedAt, now, p.quoteDeadline))
  );
}

/** Marks every payment `pick` names, and that can be cancelled, as cancelled. */
export function cancelled(
  group: readonly GroupPayee[],
  pick: (i: number) => boolean,
): GroupPayee[] {
  return group.map((p, i) =>
    pick(i) && canCancelPayment(p) ? { ...identity(p), status: "skipped", cancelled: true } : p,
  );
}

/**
 * Cancels the pay links of pool spends that were just cancelled, so they don't sit waiting.
 * Returns the links it changed, for the caller to show.
 */
async function cancelPoolLinks(
  ctx: InContext,
  before: readonly GroupPayee[],
  after: readonly GroupPayee[],
): Promise<InTransfer[]> {
  const gone = after.filter((p, i) => p.pool && p.cancelled && !before[i]?.cancelled);
  if (gone.length === 0) return [];
  const links = (await loadTransfers(ctx.vault)).filter(
    (x): x is InTransfer =>
      x.direction === "in" &&
      x.step === "requested" &&
      gone.some((p) => p.to.toLowerCase() === x.facts.oneTimeBscAddress?.toLowerCase()),
  );
  const done: InTransfer[] = [];
  for (const l of links) {
    // Each link under its own lock, read again: its runner may have seen the payment land.
    // Nothing takes a link's lock and then a Pocket's, so waiting for it here is safe.
    const next = await withTransferLock(l.id, async () => {
      const now = await loadTransfer(ctx.vault, l.id);
      if (now?.direction !== "in" || now.step !== "requested") return null;
      const to = now.facts.oneTimeBscAddress;
      const wei = now.facts.amountOut;
      // BNB already there goes into the pool on its own; that link is left to finish.
      if (to && wei && (await linkState(to, BigInt(wei))) !== "open") return null;
      const cancelledLink = applyEvent(now, "link_cancelled", Date.now(), {
        note: "Its Pocket spend was cancelled.",
      });
      await saveTransfer(ctx.vault, cancelledLink);
      return cancelledLink;
    });
    if (next) done.push(next);
  }
  return done;
}

/** A Pocket, or a group payment in progress or failed there: the steps a payment waits in. */
function holdsPayments(t: InTransfer): boolean {
  const step = t.step === "failed" ? t.resumeStep : t.step;
  return step === "pocket" || step === "paying_group";
}

/**
 * Cancels one payment of a group or Pocket before anything is signed for it, such as a
 * spend waiting for the rate or a person 1Click won't pay. The ZEC stays in the account.
 */
export async function cancelPayment(
  ctx: InContext,
  id: string,
  index: number,
): Promise<InTransfer> {
  return withTransferLock(id, async () => {
    const t = await loadTransfer(ctx.vault, id);
    if (t?.direction !== "in" || !t.facts.group || !holdsPayments(t)) {
      throw new Error("This payment can't be cancelled now.");
    }
    const p = t.facts.group[index];
    if (!p || !canCancelPayment(p)) {
      throw new GroupError("This payment is already on its way; wait for it to finish.");
    }
    const group = cancelled(t.facts.group, (i) => i === index);
    const facts = { ...t.facts, group };
    if (facts.groupCostNow?.index === index) delete facts.groupCostNow;
    const saved: InTransfer = { ...t, facts, updatedAt: Date.now() };
    await saveTransfer(ctx.vault, saved);
    await cancelPoolLinks(ctx, t.facts.group, group);
    return saved;
  });
}

/**
 * Accepts the higher cost a payment is waiting on: it becomes the plan, so the payment goes
 * ahead at about that price. Only the cost the user was shown is accepted, not a later one.
 */
export async function acceptHigherPrice(
  ctx: InContext,
  id: string,
  index: number,
  amountIn: string,
): Promise<InTransfer> {
  return withTransferLock(id, async () => {
    const t = await loadTransfer(ctx.vault, id);
    if (t?.direction !== "in" || !t.facts.group || !holdsPayments(t)) {
      throw new Error("This payment isn't waiting for a price.");
    }
    const ask = t.facts.groupCostNow;
    const p = t.facts.group[index];
    if (!p || ask?.index !== index || ask.amountIn !== amountIn || !canCancelPayment(p)) {
      throw new GroupError("The price changed. Check it again.");
    }
    const group = t.facts.group.map((x, j) => {
      if (j !== index) return x;
      const next: GroupPayee = { ...x, quotedIn: amountIn };
      delete next.floorSince;
      return next;
    });
    const facts = { ...t.facts, group };
    delete facts.groupCostNow;
    const saved: InTransfer = { ...t, facts, updatedAt: Date.now() };
    await saveTransfer(ctx.vault, saved);
    return saved;
  });
}

/**
 * Empties a Pocket: what is left goes back to the shielded address it was filled from. A
 * spend nothing was signed for is cancelled first; one already on its way finishes.
 */
export async function closePocket(ctx: InContext, id: string): Promise<InTransfer> {
  return withTransferLock(id, async () => {
    const t = await loadTransfer(ctx.vault, id);
    if (t?.direction !== "in" || !t.facts.pocket || !holdsPayments(t)) {
      throw new Error("This Pocket isn't open.");
    }
    const group = cancelled(t.facts.group ?? [], () => true);
    const saved: InTransfer = {
      ...t,
      facts: { ...t.facts, pocketClosing: true, group },
      updatedAt: Date.now(),
    };
    await saveTransfer(ctx.vault, saved);
    await cancelPoolLinks(ctx, t.facts.group ?? [], group);
    return saved;
  });
}

/** Stops leaving time between people: whoever is left is paid one after another from now. */
export async function payRestNow(ctx: InContext, id: string): Promise<InTransfer> {
  return withTransferLock(id, async () => {
    const t = await loadTransfer(ctx.vault, id);
    if (t?.direction !== "in" || !t.facts.groupSpread || !holdsPayments(t)) {
      throw new Error("These payments aren't waiting.");
    }
    const facts = { ...t.facts };
    delete facts.groupSpread;
    delete facts.groupNextAt;
    const saved: InTransfer = { ...t, facts, updatedAt: Date.now() };
    await saveTransfer(ctx.vault, saved);
    return saved;
  });
}

/** What a payment is, without how far it got: kept across a refund and a new quote. */
function identity(
  p: GroupPayee,
): Pick<GroupPayee, "to" | "amount" | "invoice" | "token" | "pool" | "quotedIn"> {
  return {
    to: p.to,
    amount: p.amount,
    ...(p.invoice ? { invoice: true as const } : {}),
    ...(p.token ? { token: p.token } : {}),
    ...(p.pool ? { pool: true as const } : {}),
    ...(p.quotedIn ? { quotedIn: p.quotedIn } : {}),
  };
}

/** Returns `t` with person `i` replaced by `p`. */
function withPayee(
  t: InTransfer,
  group: readonly GroupPayee[],
  i: number,
  p: GroupPayee,
): InTransfer {
  return {
    ...t,
    facts: { ...t.facts, group: group.map((x, j) => (j === i ? p : x)) },
    updatedAt: Date.now(),
  };
}

/** Draws the random time the next person waits for, when payments are spread out. */
function withNextGap(t: InTransfer): InTransfer {
  if (!t.facts.groupSpread || nextGroupPayee(t.facts.group ?? []) === -1) return t;
  return {
    ...t,
    facts: { ...t.facts, groupNextAt: pickGroupGap(Date.now(), secureRandom01()) },
    updatedAt: Date.now(),
  };
}

type Save = (
  next: InTransfer,
  extra?: Omit<Advance<InTransfer>, "transfer">,
) => Promise<Advance<InTransfer>>;

/** Leftover ZEC worth sending back: more than two payout fees, so the fee doesn't eat it. */
const REST_MIN_ZAT = 2n * ZEC_PAYOUT_FEE_ZAT;

/**
 * Signs the intent that funds `quote` from the private account; nothing leaves the device yet.
 * The intent may not outlive its quote: after the quote ends the payment is quoted again, and
 * an intent still valid then could pay it twice.
 */
async function signFunding(
  key: OneTimeKey,
  account: string,
  depositAddress: string,
  maxAmount: bigint,
  quoteDeadline: number,
): Promise<{ payload: string; signature: string }> {
  const payload = await generatePayoutIntent(depositAddress, account);
  checkPayoutIntent(payload, {
    signerId: account,
    depositAddress,
    maxAmount,
    now: Date.now(),
    quoteDeadline,
  });
  const signature = await oneTimeAccount(key).signMessage({ message: payload });
  return { payload, signature: encodeErc191Signature(signature) };
}

/** Signs and submits the intent that funds a quote from the private account. */
async function fundFromAccount(...args: Parameters<typeof signFunding>): Promise<string> {
  const { payload, signature } = await signFunding(...args);
  return submitPayoutIntent(payload, signature);
}

/** How soon a payment is looked at after it was sent, and then again until it lands. */
const FIRST_LOOK_MS = 8 * SECOND;
const LOOK_AGAIN_MS = 4 * SECOND;

/** The live quote that pays `p` from the private account. */
function payoutQuote(p: GroupPayee, token: PocketToken, account: string): QuoteBody {
  return token === "ZEC"
    ? holdPayoutQuote({
        dry: false,
        now: Date.now(),
        amountZec: BigInt(p.amount),
        account,
        zcashRecipient: p.to,
      })
    : groupPayoutQuote({
        dry: false,
        now: Date.now(),
        amountOut: BigInt(p.amount),
        token,
        account,
        recipient: p.to,
      });
}

/**
 * Why a live quote isn't signed on its own: its price is far from the plan. A ZEC spend must
 * deliver close to what it sends, and a payout may cost little more than it did when it was
 * planned. The payment waits for the rate or for the user: a ZEC spend a day at the close
 * limit and then a wider one; a payout at its planned cost until the user accepts the higher
 * one or cancels it. Nothing was signed, so either can be. Null when the price is fine.
 */
function priceRefusal(
  p: GroupPayee,
  q: { amountIn: bigint; minAmountOut: bigint },
  token: PocketToken,
  who: string,
): { why: string; costNow?: string } | null {
  if (token === "ZEC") {
    const late = !holdFloorApplies(p.floorSince);
    const floor = holdOutFloor(BigInt(p.amount), late ? HOLD_LATE_FLOOR_BPS : HOLD_OUT_FLOOR_BPS);
    if (q.minAmountOut >= floor) return null;
    return {
      why: `Sending ${who} would deliver ${zatsToZecString(q.minAmountOut)} ZEC, below the ${zatsToZecString(floor)} expected.`,
    };
  }
  if (!p.quotedIn || q.amountIn <= costCeiling(BigInt(p.quotedIn))) return null;
  return {
    why: `Paying ${who} now costs ${zatsToZecString(q.amountIn)} ZEC, more than the ${zatsToZecString(BigInt(p.quotedIn))} planned.`,
    costNow: q.amountIn.toString(),
  };
}

/** `p` with its live quote, ready to be saved before anything is signed for it. */
function withQuote(
  p: GroupPayee,
  q: { amountIn: bigint; depositAddress?: string | undefined; deadline?: string | undefined },
  token: PocketToken,
): GroupPayee & { depositAddress: string } {
  if (!q.depositAddress) throw new Error("1Click returned no deposit address for the payment.");
  return {
    ...identity(p),
    // A payment planned without a cost (an older one) keeps its first live quote as the
    // plan, so a later quote can't cost more than that without the user's OK.
    ...(token !== "ZEC" && !p.quotedIn ? { quotedIn: q.amountIn.toString() } : {}),
    status: "pending",
    depositAddress: q.depositAddress,
    quotedAt: Date.now(),
    ...(q.deadline ? { quoteDeadline: q.deadline } : {}),
    ...(p.attempts !== undefined ? { attempts: p.attempts } : {}),
  };
}

/**
 * Pays everyone who is left at the same time, from the private-shard account. Every person has
 * their own quote and their own signed intent, so one that waits or fails holds nobody else up.
 * All the quotes' deposit addresses are saved before the first intent is signed, so a reload
 * tracks the payments instead of sending any of them twice.
 */
async function payTogether(
  ctx: InContext,
  given: InTransfer,
  key: OneTimeKey,
  account: string,
  save: Save,
): Promise<Advance<InTransfer>> {
  let t = given;
  const people = () => t.facts.group ?? [];
  const groupToken = t.facts.groupToken ?? "BNB";
  const tokenOf = (p: GroupPayee): PocketToken => p.token ?? groupToken;
  const who = (i: number) => `person ${String(i + 1)}`;
  // Answers come back in any order; each is written into the newest copy, one save at a time.
  let writes: Promise<void> = Promise.resolve();
  const put = (i: number, p: GroupPayee): Promise<void> => {
    t = withPayee(t, people(), i, p);
    const copy = t;
    writes = writes.then(() => saveTransfer(ctx.vault, copy));
    return writes;
  };
  const errors: unknown[] = [];
  const note = (rs: PromiseSettledResult<unknown>[]) => {
    for (const r of rs) if (r.status === "rejected") errors.push(r.reason);
  };
  const open = () =>
    people()
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.status !== "paid" && p.status !== "skipped");

  // 1. What became of the payments that already have a quote.
  const waiting = new Set<number>();
  note(
    await inTurns(
      open().filter(({ p }) => p.depositAddress),
      async ({ p, i }) => {
        // Until 1Click answers, this payment counts as on its way: it is never quoted again.
        waiting.add(i);
        const s = await getStatus(p.depositAddress as string);
        const outcome = swapOutcome(s.status);
        if (p.status !== "sent") {
          // Quoted before a reload, with the intent maybe out and its answer lost.
          if (outcome === "success" || IN_FLIGHT.has(s.status)) {
            return put(i, { ...p, status: "sent" });
          }
          if (!payoutMaySettle(p.quotedAt, Date.now(), p.quoteDeadline)) waiting.delete(i);
          return;
        }
        if (outcome === "success") {
          waiting.delete(i);
          return put(i, {
            ...p,
            status: "paid",
            ...(s.payoutTxHash ? { payoutTx: s.payoutTxHash } : {}),
            ...(s.confidentiality ? { confidentiality: s.confidentiality } : {}),
          });
        }
        if (outcome === "refunded" || outcome === "failed") {
          // The refund lands back in the private account; the payment is quoted again below.
          waiting.delete(i);
          return put(i, {
            ...identity(p),
            status: "pending",
            attempts: (p.attempts ?? 0) + 1,
          });
        }
      },
    ),
  );

  // 2. Invoices someone else paid since the start are skipped, so none is paid twice.
  const fresh = () => open().filter(({ p, i }) => p.status !== "sent" && !waiting.has(i));
  const unread = new Set<number>();
  note(
    await inTurns(
      fresh().filter(({ p }) => p.invoice),
      async ({ p, i }) => {
        unread.add(i);
        const state = await linkState(p.to, BigInt(p.amount));
        unread.delete(i);
        if (state !== "open") await put(i, { ...p, status: "skipped" });
      },
    ),
  );

  // 3. A live quote for everyone else, all at once.
  const stuck: number[] = [];
  const next = fresh().filter(({ p, i }) => {
    if (unread.has(i)) return false;
    if ((p.attempts ?? 0) < MAX_PAYOUT_ATTEMPTS) return true;
    stuck.push(i);
    return false;
  });
  let short: string | null = null;
  if (next.length > 0) {
    let held: bigint;
    try {
      held = await readHeldZec(key, account);
    } catch (e) {
      return save(t, {
        waitMs: 10 * SECOND,
        detail: `Can't read the private account yet (${errorMessage(e)}); retrying`,
      });
    }
    // What is on its way may not have left the balance yet: it is never counted as spare.
    let spare = open().reduce(
      (sum, { p, i }) =>
        p.status === "sent" || waiting.has(i) ? sum - BigInt(p.zecIn ?? p.quotedIn ?? "0") : sum,
      held,
    );
    if (held === 0n) short = "Waiting for the ZEC to show in the private account";
    const quotes = held === 0n ? [] : next;
    const answers = await inTurns(quotes, ({ p }) => getQuote(payoutQuote(p, tokenOf(p), account)));
    note(answers);
    const ready: { i: number; p: GroupPayee & { depositAddress: string }; cap: bigint }[] = [];
    let ask: { index: number; amountIn: string } | undefined;
    quotes.forEach(({ p, i }, n) => {
      const r = answers[n];
      if (r?.status !== "fulfilled") return;
      const q = r.value;
      if (q.amountIn > spare) {
        short ??= `Paying ${who(i)} needs ${zatsToZecString(q.amountIn)} ZEC; the account has ${zatsToZecString(spare > 0n ? spare : 0n)} spare. Waiting for the rate.`;
        return;
      }
      const refusal = priceRefusal(p, q, tokenOf(p), who(i));
      if (refusal) {
        t = withPayee(t, people(), i, { ...p, floorSince: p.floorSince ?? Date.now() });
        if (refusal.costNow) ask ??= { index: i, amountIn: refusal.costNow };
        short ??= `${refusal.why} Waiting for the rate.`;
        return;
      }
      // A quote that ran out unpaid counts as a try, so one 1Click never takes ends in the open.
      const tries = p.depositAddress ? { attempts: (p.attempts ?? 0) + 1 } : {};
      const quoted = withQuote({ ...p, ...tries }, q, tokenOf(p));
      spare -= q.amountIn;
      t = withPayee(t, people(), i, quoted);
      // The intent may move only what this payment costs, never the rest of the account.
      ready.push({ i, p: quoted, cap: tokenOf(p) === "ZEC" ? BigInt(p.amount) : q.amountIn });
    });
    const facts = { ...t.facts };
    if (ask) facts.groupCostNow = ask;
    else delete facts.groupCostNow;
    t = { ...t, facts, updatedAt: Date.now() };
    await saveTransfer(ctx.vault, t);

    // 4. One signed intent each.
    note(
      await inTurns(ready, async ({ i, p, cap }) => {
        let signed: { payload: string; signature: string };
        try {
          signed = await signFunding(
            key,
            account,
            p.depositAddress,
            cap,
            quoteEnd(p.quotedAt ?? Date.now(), p.quoteDeadline),
          );
        } catch (e) {
          // Nothing was signed or sent for this quote, so the person can be quoted again.
          await put(i, {
            ...identity(p),
            status: "pending",
            ...(p.attempts !== undefined ? { attempts: p.attempts } : {}),
          });
          throw e;
        }
        let intentHash: string;
        try {
          intentHash = await submitPayoutIntent(signed.payload, signed.signature);
        } catch {
          // The intent may be out with only its answer lost: watch this quote, send nothing more.
          waiting.add(i);
          return;
        }
        await put(i, { ...p, status: "sent", intentHash, zecIn: cap.toString() });
      }),
    );
  }
  await writes;

  const left = open();
  const moving = left.filter(({ p }) => p.status === "sent").length;
  const paid = people().filter((p) => p.status === "paid").length;
  // Nobody's payment is moving and something went wrong: stop where the user can see it. The
  // ZEC of everyone not paid is still in the private account.
  if (moving === 0 && waiting.size === 0) {
    if (errors.length > 0) throw errors[0];
    if (stuck.length > 0 && stuck.length === left.length) {
      const i = stuck[0] ?? 0;
      throw new Error(
        `Paying ${who(i)} failed ${String(people()[i]?.attempts)} times. The ZEC is still in the private account; try again later.`,
      );
    }
  }
  if (left.length === 0) return save(t, { waitMs: SECOND, detail: "Everyone is paid" });
  const sentNow = moving > (given.facts.group ?? []).filter((p) => p.status === "sent").length;
  return save(t, {
    waitMs:
      moving > 0
        ? sentNow
          ? FIRST_LOOK_MS
          : LOOK_AGAIN_MS
        : waiting.size > 0
          ? 10 * SECOND
          : MINUTE,
    detail:
      moving > 0 || short === null
        ? `Paid ${String(paid)} of ${String(paid + left.length)}`
        : short,
  });
}

/**
 * One step of paying a group, from the private-shard account: track the payment in flight,
 * or pay the next person, or, once everyone is paid, send the leftover ZEC back to the payer.
 * Each quote's deposit address is saved before anything is signed, so a reload tracks a
 * payment instead of sending it twice.
 */
export async function payGroup(
  ctx: InContext,
  t: InTransfer,
  save: Save,
): Promise<Advance<InTransfer>> {
  const group = t.facts.group;
  const account = t.facts.holdAccount;
  const token = t.facts.groupToken ?? "BNB";
  if (!group || !account) throw new Error("This transfer has no group to pay.");
  const key = await loadOneTimeKey(ctx.vault, t.id);
  if (!key) throw new Error("The one-time key for this payment is missing from the vault.");
  if (confidentialAccountId(key.address) !== account) {
    throw new Error("The vault's one-time key does not match the private account.");
  }

  const i = nextGroupPayee(group);
  if (i === -1) {
    // A Pocket stays open until the user empties it; nothing moves until they spend.
    if (t.facts.pocket && !t.facts.pocketClosing) {
      return { transfer: t, waitMs: MINUTE, detail: "In your Pocket" };
    }
    return finishGroup(t, key, account, save);
  }
  const p = group[i];
  if (!p) throw new Error("This group has no such person.");
  // Fast: everyone who is left goes out together. One person, or a random time between
  // people, goes through the steps below.
  const left = group.filter((x) => x.status !== "paid" && x.status !== "skipped").length;
  if (left > 1 && !t.facts.groupSpread) return payTogether(ctx, t, key, account, save);
  const who = t.facts.pocket
    ? `spend ${String(i + 1)}`
    : `person ${String(i + 1)} of ${String(group.length)}`;
  const spendToken = p.token ?? token;
  const set = (change: Partial<GroupPayee>): InTransfer =>
    withPayee(t, group, i, { ...p, ...change });

  if (p.status === "sent" && p.depositAddress) {
    const s = await getStatus(p.depositAddress);
    switch (swapOutcome(s.status)) {
      case "success":
        return save(
          withNextGap(
            set({
              status: "paid",
              ...(s.payoutTxHash ? { payoutTx: s.payoutTxHash } : {}),
              ...(s.confidentiality ? { confidentiality: s.confidentiality } : {}),
            }),
          ),
          {
            waitMs: SECOND,
            detail: `Paid ${who}`,
          },
        );
      case "refunded":
      case "failed":
        // The refund lands back in the private account; the payment is quoted again.
        return save(
          withPayee(t, group, i, {
            ...identity(p),
            status: "pending",
            attempts: (p.attempts ?? 0) + 1,
          }),
          { waitMs: 30 * SECOND, detail: `1Click returned ${who}'s payment; trying again` },
        );
      default:
        return {
          transfer: t,
          waitMs: LOOK_AGAIN_MS,
          detail: `Paying ${who}: ${s.status.toLowerCase().replaceAll("_", " ")}`,
        };
    }
  }

  // A quote taken before a reload, whose intent may have gone out with the answer lost.
  if (p.depositAddress && !p.intentHash) {
    const s = await getStatus(p.depositAddress);
    if (swapOutcome(s.status) === "success" || IN_FLIGHT.has(s.status)) {
      return save(set({ status: "sent" }), { waitMs: 15 * SECOND });
    }
    if (payoutMaySettle(p.quotedAt, Date.now(), p.quoteDeadline)) {
      return {
        transfer: t,
        waitMs: 30 * SECOND,
        detail: `Checking ${who}'s payment after the reload`,
      };
    }
  }

  // Spread out: nothing is quoted or signed for this person until their time comes. A payment
  // that was refunded has already waited, so it goes again at once.
  if (t.facts.groupSpread && !p.depositAddress && !p.attempts) {
    const now = Date.now();
    const at = t.facts.groupNextAt;
    // No time drawn yet, or one the device's clock has jumped far behind: draw it now.
    if (at === undefined || at - now > GROUP_GAP.maxMs) {
      return save(withNextGap(t), { waitMs: SECOND });
    }
    if (now < at) {
      const min = Math.max(1, Math.round((at - now) / MINUTE));
      return {
        transfer: t,
        waitMs: Math.min(at - now, MINUTE),
        detail: `Paying ${who} in about ${String(min)} min, at a random time`,
      };
    }
  }

  // An invoice paid by someone else since the start: skip it, so it isn't paid twice.
  if (p.invoice && !p.depositAddress && (await linkState(p.to, BigInt(p.amount))) !== "open") {
    return save(set({ status: "skipped" }), {
      waitMs: SECOND,
      detail: `Invoice ${String(i + 1)} was already paid; skipped`,
    });
  }

  if ((p.attempts ?? 0) >= MAX_PAYOUT_ATTEMPTS) {
    throw new Error(
      `Paying ${who} failed ${String(p.attempts)} times. The ZEC is still in the private account; try again later.`,
    );
  }
  let held: bigint;
  try {
    held = await readHeldZec(key, account);
  } catch (e) {
    return {
      transfer: t,
      waitMs: 2 * MINUTE,
      detail: `Can't read the private account yet (${errorMessage(e)}); retrying`,
    };
  }
  if (held === 0n) {
    return {
      transfer: t,
      waitMs: MINUTE,
      detail: "Waiting for the ZEC to show in the private account",
    };
  }
  const q = await getQuote(payoutQuote(p, spendToken, account));
  if (!q.depositAddress) throw new Error("1Click returned no deposit address for the payment.");
  if (q.amountIn > held) {
    // The rate moved past the margin. Nothing was signed; the ZEC stays in the account.
    return {
      transfer: t,
      waitMs: 10 * MINUTE,
      detail: `Paying ${who} needs ${zatsToZecString(q.amountIn)} ZEC; the account holds ${zatsToZecString(held)}. Waiting for the rate.`,
    };
  }
  const refused = priceRefusal(p, q, spendToken, who);
  if (refused) {
    const { why: refusal, costNow } = refused;
    const detail = costNow
      ? `${refusal} Waiting for the rate; accept the higher price, or cancel it to keep the ZEC.`
      : `${refusal} Waiting for the rate; cancel it to keep the ZEC.`;
    const ask = costNow ? { index: i, amountIn: costNow } : undefined;
    const same =
      p.floorSince !== undefined &&
      t.facts.groupCostNow?.index === ask?.index &&
      t.facts.groupCostNow?.amountIn === ask?.amountIn;
    if (same) return { transfer: t, waitMs: 10 * MINUTE, detail };
    const waiting = set({ floorSince: p.floorSince ?? Date.now() });
    const facts = { ...waiting.facts };
    if (ask) facts.groupCostNow = ask;
    else delete facts.groupCostNow;
    return save({ ...waiting, facts }, { waitMs: 10 * MINUTE, detail });
  }
  const fresh = withQuote(p, q, spendToken);
  const quoted = withPayee(t, group, i, fresh);
  delete quoted.facts.groupCostNow;
  await saveTransfer(ctx.vault, quoted);
  // The intent may move only what this payment costs, never the rest of the account.
  const cap = spendToken === "ZEC" ? BigInt(p.amount) : q.amountIn;
  const intentHash = await fundFromAccount(
    key,
    account,
    q.depositAddress,
    cap,
    quoteEnd(fresh.quotedAt ?? Date.now(), q.deadline),
  );
  const sent = withPayee(quoted, quoted.facts.group ?? group, i, {
    ...fresh,
    status: "sent",
    intentHash,
    zecIn: q.amountIn.toString(),
  });
  return save(sent, { waitMs: FIRST_LOOK_MS, detail: `Paying ${who}` });
}

/** Everyone is paid: send what is left back to the payer's shielded address, then finish. */
async function finishGroup(
  t: InTransfer,
  key: OneTimeKey,
  account: string,
  save: Save,
): Promise<Advance<InTransfer>> {
  const rest = t.facts.groupRest;
  const done = (note: string, extra: Partial<GroupRest> = {}) =>
    save(
      applyEvent(t, "group_paid", Date.now(), {
        ...(rest ? { facts: { groupRest: { ...rest, ...extra } } } : {}),
        note,
      }),
    );
  if (rest?.depositAddress && (rest.status === "sent" || !rest.intentHash)) {
    const s = await getStatus(rest.depositAddress);
    const outcome = swapOutcome(s.status);
    if (outcome === "success") {
      return done(
        t.facts.refundedToAccount
          ? `1Click refunded the payment; ${zatsToZecString(BigInt(rest.amount))} ZEC went back to your shielded address.`
          : `Everyone is paid; ${zatsToZecString(BigInt(rest.amount))} ZEC went back to your shielded address.`,
        { status: "paid" },
      );
    }
    if (rest.status === "sent") {
      if (outcome === "pending") {
        return { transfer: t, waitMs: 15 * SECOND, detail: "Returning the leftover ZEC" };
      }
      // Refunded back into the account: quote the return again, a few times at most.
      const attempts = (rest.attempts ?? 0) + 1;
      if (attempts >= MAX_PAYOUT_ATTEMPTS) {
        throw new Error(
          `Returning the leftover ZEC was refunded ${String(attempts)} times. It is still in the private account; try again later.`,
        );
      }
      const again: InTransfer = { ...t, facts: { ...t.facts }, updatedAt: Date.now() };
      delete again.facts.groupRest;
      again.facts.groupRestAttempts = attempts;
      return save(again, {
        waitMs: 30 * SECOND,
        detail: "1Click returned the leftover ZEC; trying again",
      });
    }
    // Quoted before a reload, with the intent maybe sent and the answer lost.
    if (IN_FLIGHT.has(s.status)) {
      return save(
        {
          ...t,
          facts: { ...t.facts, groupRest: { ...rest, status: "sent" } },
          updatedAt: Date.now(),
        },
        { waitMs: 15 * SECOND },
      );
    }
    if (payoutMaySettle(rest.quotedAt, Date.now(), rest.quoteDeadline)) {
      return { transfer: t, waitMs: 30 * SECOND, detail: "Checking the leftover ZEC's return" };
    }
  }
  let held: bigint;
  try {
    held = await readHeldZec(key, account);
  } catch (e) {
    return {
      transfer: t,
      waitMs: 2 * MINUTE,
      detail: `Can't read the private account yet (${errorMessage(e)}); retrying`,
    };
  }
  const to = t.facts.groupRestTo;
  // Too little to send back, or nowhere shielded to send it: the one-time key recovers it.
  const keepsRest = () =>
    save(
      applyEvent(t, "group_paid", Date.now(), {
        facts: { groupLeft: held.toString() },
        note: `Everyone is paid; ${zatsToZecString(held)} ZEC stays in the private account.`,
      }),
    );
  if (held === 0n) return done("Everyone is paid.");
  if (!to || held <= REST_MIN_ZAT) return keepsRest();
  let q: Awaited<ReturnType<typeof getQuote>>;
  try {
    q = await getQuote(
      holdPayoutQuote({
        dry: false,
        now: Date.now(),
        amountZec: held,
        account,
        zcashRecipient: to,
      }),
    );
  } catch (e) {
    // 1Click's own minimum moves with the price of ZEC and can be above REST_MIN_ZAT.
    if (amountTooLow(e)) return keepsRest();
    throw e;
  }
  if (!q.depositAddress) throw new Error("1Click returned no deposit address for the return.");
  // ZEC back to ZEC loses only 1Click's fee: a return quoted for much less waits, as a held
  // payout does, a day at the close limit and then at a wider one.
  const since = t.facts.groupRestFloorSince;
  const floor = holdOutFloor(
    held,
    holdFloorApplies(since) ? HOLD_OUT_FLOOR_BPS : HOLD_LATE_FLOOR_BPS,
  );
  if (q.minAmountOut < floor) {
    const detail = `Returning the leftover would deliver ${zatsToZecString(q.minAmountOut)} ZEC, below the ${zatsToZecString(floor)} expected. Waiting for a better quote.`;
    if (since !== undefined) return { transfer: t, waitMs: 10 * MINUTE, detail };
    return save(
      { ...t, facts: { ...t.facts, groupRestFloorSince: Date.now() }, updatedAt: Date.now() },
      { waitMs: 10 * MINUTE, detail },
    );
  }
  const pending: GroupRest = {
    amount: held.toString(),
    depositAddress: q.depositAddress,
    quotedAt: Date.now(),
    ...(q.deadline ? { quoteDeadline: q.deadline } : {}),
    status: "pending",
    ...(t.facts.groupRestAttempts ? { attempts: t.facts.groupRestAttempts } : {}),
  };
  const quoted: InTransfer = {
    ...t,
    facts: { ...t.facts, groupRest: pending },
    updatedAt: Date.now(),
  };
  await save(quoted);
  const intentHash = await fundFromAccount(
    key,
    account,
    q.depositAddress,
    held,
    quoteEnd(pending.quotedAt ?? Date.now(), q.deadline),
  );
  return save(
    {
      ...quoted,
      facts: { ...quoted.facts, groupRest: { ...pending, status: "sent", intentHash } },
      updatedAt: Date.now(),
    },
    { waitMs: 15 * SECOND, detail: "Returning the leftover ZEC" },
  );
}
