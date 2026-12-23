import {
  applyEvent,
  bridgeInHoldQuote,
  checkGroup,
  GroupError,
  checkPayoutIntent,
  confidentialAccountId,
  createTransfer,
  encodeErc191Signature,
  groupFundAmount,
  groupPayoutQuote,
  holdPayoutQuote,
  newTransferId,
  nextGroupPayee,
  orchardRefundAddress,
  shieldedRefundAddress,
  swapOutcome,
  ZEC_PAYOUT_FEE_ZAT,
  zatsToZecString,
  type GroupPayee,
  type GroupRest,
  type GroupToken,
  type InTransfer,
  type QuoteBody,
} from "@underpass/core";
import { readHeldZec } from "../confidential";
import { newOneTimeKey, oneTimeAccount, type OneTimeKey } from "../keys";
import { network } from "../network";
import {
  generatePayoutIntent,
  getQuote,
  getStatus,
  OneClickError,
  submitPayoutIntent,
} from "../oneclick";
import { withTransferLock } from "../locks";
import { loadOneTimeKey, loadTransfer, saveOneTimeKey, saveTransfer } from "../transfers";
import { errorMessage, MINUTE, SECOND, type Advance } from "./common";
import { IN_FLIGHT, MAX_PAYOUT_ATTEMPTS, payoutMaySettle } from "./hold";
import { createPayLink, TransparentRefundNeeded, type InContext, type ZcashSender } from "./in";
import { linkState } from "./pay";
import { env } from "../env";

/** Whether this site can pay a group: it needs NEAR's private shard, as the hold does. */
export const groupPayAvailable = env.NEXT_PUBLIC_ENABLE_HOLD;

export type GroupInput = {
  /** People to pay; an invoice is an Underpass pay link, paid into its owner's pool account. */
  payees: { to: string; amount: bigint; invoice?: boolean }[];
  token: GroupToken;
  /** Where refunds and leftover ZEC go: NoirWallet's address or a pasted one. */
  zcash: Pick<ZcashSender, "shieldedAddress" | "transparentAddress">;
  allowTransparentRefund?: boolean;
};

/**
 * What a group costs today, in zatoshis: each person's exact payout, quoted from a
 * private-shard account, plus the margin. Quotes nothing that can be paid.
 */
export async function quoteGroup(
  input: Pick<GroupInput, "payees" | "token">,
): Promise<{ perPerson: bigint[]; total: bigint }> {
  const group = checkGroup(input.payees);
  // Any account id works for a dry quote; the real one comes from the transfer's own key.
  const account = confidentialAccountId(newOneTimeKey().address);
  const perPerson = await Promise.all(
    group.map(async (p) => {
      const q = await getQuote(
        groupPayoutQuote({
          dry: true,
          now: Date.now(),
          amountOut: BigInt(p.amount),
          token: input.token,
          account,
          recipient: p.to,
        }),
      );
      return q.amountIn;
    }),
  );
  return { perPerson, total: groupFundAmount(perPerson.reduce((a, b) => a + b, 0n)) };
}

/**
 * Invoices are pay links: they take BNB, and each one is paid once. One that already holds
 * BNB, or whose owner has moved it on, is refused before anything is quoted.
 */
async function checkInvoices(group: readonly GroupPayee[], token: GroupToken): Promise<void> {
  const invoices = group.map((p, i) => ({ p, n: i + 1 })).filter(({ p }) => p.invoice);
  if (invoices.length === 0) return;
  if (token !== "BNB") throw new GroupError("Invoices are paid in BNB.");
  const states = await Promise.all(invoices.map(({ p }) => linkState(p.to)));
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
  const group = checkGroup(input.payees);
  await checkInvoices(group, input.token);
  const refunds = refundAddresses(input);
  const { total } = await quoteGroup(input);
  return fundPrivateAccount(ctx, total, refunds, input.allowTransparentRefund, {
    group,
    groupToken: input.token,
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
  const ask = (zcashRefundTo: string) =>
    getQuote(
      bridgeInHoldQuote({ dry: false, now: Date.now(), amountZec: total, account, zcashRefundTo }),
    );
  let q;
  let refundTo = shielded ?? (transparent as string);
  try {
    q = await ask(refundTo);
  } catch (e) {
    const refundRefused = e instanceof OneClickError && /refund/i.test(e.message);
    if (!shielded || !refundRefused || !transparent) throw e;
    if (!allowTransparentRefund) throw new TransparentRefundNeeded();
    refundTo = transparent;
    q = await ask(refundTo);
  }
  if (!q.depositAddress) throw new Error("1Click returned no deposit address.");

  await saveOneTimeKey(ctx.vault, id, key);
  let t = createTransfer("in", network.network, id, Date.now(), {
    ...facts,
    holdAccount: account,
    // Leftover ZEC goes back only to a shielded address; a transparent one would show it.
    ...(shielded && refundTo === shielded ? { groupRestTo: shielded } : {}),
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

/** Smallest Pocket: enough to cover a few payout fees and still spend something. */
export const POCKET_MIN_ZAT = 100_000n;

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
): Promise<InTransfer> {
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
    if (spend.kind === "pool") {
      const link = await createPayLink(ctx, { depositWei: spend.depositWei });
      next = {
        to: link.facts.oneTimeBscAddress as string,
        amount: link.facts.amountOut as string,
        status: "pending",
        invoice: true,
        pool: true,
        token: "BNB",
      };
    } else if (spend.kind === "zcash") {
      const to = orchardRefundAddress(spend.to, network.network);
      if (spend.amount <= ZEC_PAYOUT_FEE_ZAT) throw new GroupError("That is less than the fee.");
      next = { to, amount: spend.amount.toString(), status: "pending", token: "ZEC" };
    } else {
      const [checked] = checkGroup([{ to: spend.to, amount: spend.amount }]);
      if (!checked) throw new GroupError("Add someone to pay.");
      next = { ...checked, token: spend.token };
    }
    const saved: InTransfer = {
      ...t,
      facts: { ...t.facts, group: [...group, next] },
      updatedAt: Date.now(),
    };
    await saveTransfer(ctx.vault, saved);
    return saved;
  });
}

/** Empties a Pocket: what is left goes back to the shielded address it was filled from. */
export async function closePocket(ctx: InContext, id: string): Promise<InTransfer> {
  return withTransferLock(id, async () => {
    const t = await loadTransfer(ctx.vault, id);
    if (t?.direction !== "in" || !t.facts.pocket || t.step !== "pocket") {
      throw new Error("This Pocket isn't open.");
    }
    const saved: InTransfer = {
      ...t,
      facts: { ...t.facts, pocketClosing: true },
      updatedAt: Date.now(),
    };
    await saveTransfer(ctx.vault, saved);
    return saved;
  });
}

/** What a payment is, without how far it got: kept across a refund and a new quote. */
function identity(p: GroupPayee): Pick<GroupPayee, "to" | "amount" | "invoice" | "token" | "pool"> {
  return {
    to: p.to,
    amount: p.amount,
    ...(p.invoice ? { invoice: true as const } : {}),
    ...(p.token ? { token: p.token } : {}),
    ...(p.pool ? { pool: true as const } : {}),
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

type Save = (
  next: InTransfer,
  extra?: Omit<Advance<InTransfer>, "transfer">,
) => Promise<Advance<InTransfer>>;

/** Leftover ZEC worth sending back: more than two payout fees, so the fee doesn't eat it. */
const REST_MIN_ZAT = 2n * ZEC_PAYOUT_FEE_ZAT;

/** Signs and submits the intent that funds `quote` from the private account. */
async function fundFromAccount(
  key: OneTimeKey,
  account: string,
  depositAddress: string,
  maxAmount: bigint,
): Promise<string> {
  const payload = await generatePayoutIntent(depositAddress, account);
  checkPayoutIntent(payload, { signerId: account, depositAddress, maxAmount, now: Date.now() });
  const signature = await oneTimeAccount(key).signMessage({ message: payload });
  return submitPayoutIntent(payload, encodeErc191Signature(signature));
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
          set({ status: "paid", ...(s.payoutTxHash ? { payoutTx: s.payoutTxHash } : {}) }),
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
          waitMs: 15 * SECOND,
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
    if (payoutMaySettle(p.quotedAt)) {
      return {
        transfer: t,
        waitMs: 30 * SECOND,
        detail: `Checking ${who}'s payment after the reload`,
      };
    }
  }

  // An invoice paid by someone else since the start: skip it, so it isn't paid twice.
  if (p.invoice && !p.depositAddress && (await linkState(p.to)) !== "open") {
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
  const quote: QuoteBody =
    spendToken === "ZEC"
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
          token: spendToken,
          account,
          recipient: p.to,
        });
  const q = await getQuote(quote);
  if (!q.depositAddress) throw new Error("1Click returned no deposit address for the payment.");
  if (q.amountIn > held) {
    // The rate moved past the margin. Nothing was signed; the ZEC stays in the account.
    return {
      transfer: t,
      waitMs: 10 * MINUTE,
      detail: `Paying ${who} needs ${zatsToZecString(q.amountIn)} ZEC; the account holds ${zatsToZecString(held)}. Waiting for the rate.`,
    };
  }
  const fresh: GroupPayee = {
    ...identity(p),
    status: "pending",
    depositAddress: q.depositAddress,
    quotedAt: Date.now(),
    ...(p.attempts !== undefined ? { attempts: p.attempts } : {}),
  };
  const quoted = withPayee(t, group, i, fresh);
  await saveTransfer(ctx.vault, quoted);
  const intentHash = await fundFromAccount(key, account, q.depositAddress, held);
  const sent = withPayee(quoted, quoted.facts.group ?? group, i, {
    ...fresh,
    status: "sent",
    intentHash,
    zecIn: q.amountIn.toString(),
  });
  return save(sent, { waitMs: 15 * SECOND, detail: `Paying ${who}` });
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
        `Everyone is paid; ${zatsToZecString(BigInt(rest.amount))} ZEC went back to your shielded address.`,
        { status: "paid" },
      );
    }
    if (rest.status === "sent") {
      if (outcome === "pending") {
        return { transfer: t, waitMs: 15 * SECOND, detail: "Returning the leftover ZEC" };
      }
      // Returned once and refunded: the ZEC stays in the account rather than loop.
      return done(`Everyone is paid; the leftover ZEC stays in the private account ${account}.`);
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
    if (payoutMaySettle(rest.quotedAt)) {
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
  if (!to || held <= REST_MIN_ZAT) {
    return done(
      held > 0n
        ? `Everyone is paid; ${zatsToZecString(held)} ZEC stays in the private account.`
        : "Everyone is paid.",
    );
  }
  const q = await getQuote(
    holdPayoutQuote({ dry: false, now: Date.now(), amountZec: held, account, zcashRecipient: to }),
  );
  if (!q.depositAddress) throw new Error("1Click returned no deposit address for the return.");
  const pending: GroupRest = {
    amount: held.toString(),
    depositAddress: q.depositAddress,
    quotedAt: Date.now(),
    status: "pending",
  };
  const quoted: InTransfer = {
    ...t,
    facts: { ...t.facts, groupRest: pending },
    updatedAt: Date.now(),
  };
  await save(quoted);
  const intentHash = await fundFromAccount(key, account, q.depositAddress, held);
  return save(
    {
      ...quoted,
      facts: { ...quoted.facts, groupRest: { ...pending, status: "sent", intentHash } },
      updatedAt: Date.now(),
    },
    { waitMs: 15 * SECOND, detail: "Returning the leftover ZEC" },
  );
}
