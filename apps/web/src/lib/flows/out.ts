import {
  ANONYMITY_GATE_DEFAULTS,
  applyEvent,
  newTransferId,
  bridgeOutQuote,
  countLaterDeposits,
  createTransfer,
  evaluateGate,
  swapOutcome,
  type OutTransfer,
} from "@underpass/core";
import { hexToBigInt, numberToHex, type Address, type Hex } from "viem";
import { findDeposit, loadPoolActivity } from "../asp";
import { newOneTimeKey, oneTimeAccount } from "../keys";
import { network } from "../network";
import { getQuote, getStatus, payoutTxHash, submitDepositTx } from "../oneclick";
import { ensureKeystore, findNote, poolNotes, savePool, type PoolSession } from "../pools";
import { loadOneTimeKey, saveOneTimeKey, saveTransfer } from "../transfers";
import type { Vault } from "../vault";
import {
  MINUTE,
  SECOND,
  errorMessage,
  oneTimeWallet,
  publicClient,
  transferGasReserve,
  waitForReceipt,
  type Advance,
} from "./common";

export type OutContext = {
  vault: Vault;
  /** The user's own Privacy Pools account, opened from their signature. */
  pool: PoolSession;
  owner: Address;
};

const poolVaultName = (owner: Address) => `pool/${owner.toLowerCase()}`;

function nativeAsset(): Address {
  const pools = network.privacyPools;
  if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
  return pools.nativeAsset;
}

/**
 * Step 1 of bridge out: deposit BNB into the pool from the user's wallet. The deposit is
 * public by design; the privacy comes from the withdrawal the pool later makes on its own.
 */
export async function startBridgeOut(
  ctx: OutContext,
  input: { amountWei: bigint; zcashRecipient: string },
): Promise<OutTransfer> {
  const now = Date.now();
  let t = createTransfer("out", network.network, newTransferId(), now, {
    amountIn: input.amountWei.toString(),
    zcashRecipient: input.zcashRecipient,
  });
  await saveTransfer(ctx.vault, t);

  await ensureKeystore(ctx.pool);
  const before = new Set((await poolNotes(ctx.pool)).map((n) => n.commitment.toLowerCase()));
  const receipt = await ctx.pool.deposit({
    tokenId: nativeAsset(),
    value: numberToHex(input.amountWei),
  });
  t = applyEvent(t, "deposit_sent", Date.now(), { facts: { depositTx: receipt.txHash } });
  if (!receipt.status) {
    t = applyEvent(t, "fail", Date.now(), { error: "The deposit transaction reverted." });
    await saveTransfer(ctx.vault, t);
    return t;
  }
  await ctx.pool.discoverNotes();
  const note = (await poolNotes(ctx.pool)).find((n) => !before.has(n.commitment.toLowerCase()));
  t = applyEvent(t, "deposit_confirmed", Date.now(), {
    facts: note
      ? {
          noteCommitment: note.commitment,
          poolLabel: note.label.toString(),
          noteValue: hexToBigInt(note.value).toString(),
        }
      : {},
    ...(note ? {} : { note: "Deposit mined; the note will appear once discovery catches up." }),
  });
  await savePool(ctx.pool, { store: ctx.vault, name: poolVaultName(ctx.owner) });
  await saveTransfer(ctx.vault, t);
  return t;
}

/** Moves a bridge-out transfer forward by one step, without asking the user anything. */
export async function advanceBridgeOut(
  ctx: OutContext,
  t: OutTransfer,
): Promise<Advance<OutTransfer>> {
  const save = async (next: OutTransfer, extra: Omit<Advance<OutTransfer>, "transfer"> = {}) => {
    await saveTransfer(ctx.vault, next);
    return { transfer: next, ...extra };
  };
  try {
    switch (t.step) {
      case "awaiting_asp": {
        await ctx.pool.discoverNotes();
        if (!t.facts.noteCommitment) {
          return { transfer: t, waitMs: MINUTE, detail: "Looking for the deposit's note" };
        }
        const note = await findNote(ctx.pool, t.facts.noteCommitment);
        if (note?.status === "ACTIVE") return save(applyEvent(t, "asp_approved", Date.now()));
        if (note?.status === "REJECTED") return save(applyEvent(t, "asp_rejected", Date.now()));
        return { transfer: t, waitMs: MINUTE, detail: "Waiting for the ASP to review the deposit" };
      }

      case "gated": {
        const commitment = t.facts.noteCommitment;
        if (!commitment) throw new Error("This transfer has no note to spend.");
        const activity = await loadPoolActivity();
        const dep = findDeposit(activity, commitment as Hex);
        if (!dep) return { transfer: t, waitMs: MINUTE, detail: "Waiting for the ASP snapshot" };
        const nowSec = Math.floor(Date.now() / 1000);
        const later = countLaterDeposits(activity.deposits, dep.asset, dep.timestamp);
        const gate = evaluateGate(dep.timestamp, later, nowSec, ANONYMITY_GATE_DEFAULTS);
        if (gate.ready) {
          return save(
            applyEvent(t, "gate_passed", Date.now(), { facts: { laterDepositsAtSpend: later } }),
          );
        }
        const parts = [];
        if (gate.depositsNeeded > 0) {
          parts.push(
            `${String(later)} of ${String(ANONYMITY_GATE_DEFAULTS.minLaterDeposits)} later deposits`,
          );
        }
        if (gate.secondsNeeded > 0) {
          parts.push(`${String(Math.ceil(gate.secondsNeeded / 3600))} h left of the 24 h wait`);
        }
        return { transfer: t, waitMs: 5 * MINUTE, detail: parts.join(", ") };
      }

      case "quoting":
        return save(await quoteAndWithdraw(ctx, t));

      case "withdrawing": {
        // Only reached after a reload mid-withdrawal: the note tells us what happened.
        await ctx.pool.discoverNotes();
        const note = t.facts.noteCommitment
          ? await findNote(ctx.pool, t.facts.noteCommitment)
          : undefined;
        if (note?.status === "SPENT") return save(applyEvent(t, "withdraw_confirmed", Date.now()));
        return save(
          applyEvent(t, "withdraw_failed", Date.now(), {
            note: "Withdrawal did not land; trying again.",
          }),
        );
      }

      case "swapping":
        return await forwardAndTrack(ctx, t, save);

      default:
        return { transfer: t };
    }
  } catch (e) {
    return save(applyEvent(t, "fail", Date.now(), { error: errorMessage(e) }));
  }
}

/**
 * Prepare the relayed withdrawal to a fresh one-time address, quote 1Click for what will
 * arrive there, then relay. Done in one go so the quote is fresh when the funds land.
 */
async function quoteAndWithdraw(ctx: OutContext, t: OutTransfer): Promise<OutTransfer> {
  const commitment = t.facts.noteCommitment;
  const recipient = t.facts.zcashRecipient;
  if (!commitment || !recipient) throw new Error("This transfer is missing its note or recipient.");
  const note = await findNote(ctx.pool, commitment);
  if (!note) throw new Error("The note is not in this pool account.");

  let key = await loadOneTimeKey(ctx.vault, t.id);
  if (!key) {
    key = newOneTimeKey();
    await saveOneTimeKey(ctx.vault, t.id, key);
  }

  const prepared = await ctx.pool.prepareWithdraw({
    inputCommitments: [note.commitment],
    amount: note.value,
    tokenId: nativeAsset(),
    recipientAddress: key.address,
  });
  const option = prepared.relayerOptions[0];
  if (!option) throw new Error("The relayer returned no quote for this withdrawal.");
  const received = BigInt(option.selectedQuote.quote.amountReceived);
  const swapIn = received - (await transferGasReserve());
  if (swapIn <= 0n) throw new Error("The note is too small to cover the relayer fee and gas.");

  const quote = await getQuote(
    bridgeOutQuote({
      dry: false,
      now: Date.now(),
      amountWei: swapIn,
      zcashRecipient: recipient,
      refundTo: key.address,
    }),
  );
  const q = quote.quote as { depositAddress?: string; amountOut: string; deadline?: string };
  if (!q.depositAddress) throw new Error("1Click returned no deposit address.");

  let next = applyEvent(t, "quote_accepted", Date.now(), {
    facts: {
      oneTimeBscAddress: key.address,
      oneClickDepositAddress: q.depositAddress,
      ...(q.deadline ? { oneClickDeadline: q.deadline } : {}),
      amountOut: q.amountOut,
      amountIn: swapIn.toString(),
    },
  });
  await saveTransfer(ctx.vault, next);

  try {
    const receipt = await ctx.pool.relayWithdraw(option);
    if (!receipt.status) throw new Error("The relayed withdrawal reverted.");
    next = applyEvent(next, "withdraw_confirmed", Date.now(), {
      facts: { withdrawTx: receipt.txHash },
    });
    await savePool(ctx.pool, { store: ctx.vault, name: poolVaultName(ctx.owner) });
  } catch (e) {
    next = applyEvent(next, "withdraw_failed", Date.now(), { note: errorMessage(e) });
  }
  return next;
}

async function forwardAndTrack(
  ctx: OutContext,
  t: OutTransfer,
  save: (
    n: OutTransfer,
    extra?: Omit<Advance<OutTransfer>, "transfer">,
  ) => Promise<Advance<OutTransfer>>,
): Promise<Advance<OutTransfer>> {
  const deposit = t.facts.oneClickDepositAddress;
  if (!deposit) throw new Error("This transfer has no 1Click deposit address.");

  if (!t.facts.forwardTx) {
    const key = await loadOneTimeKey(ctx.vault, t.id);
    if (!key) throw new Error("The one-time key for this transfer is missing from the vault.");
    const balance = await publicClient.getBalance({ address: key.address });
    const reserve = await transferGasReserve();
    const value = balance - reserve;
    if (value <= 0n) {
      return { transfer: t, waitMs: 15 * SECOND, detail: "Waiting for the withdrawal to arrive" };
    }
    const hash = await oneTimeWallet(key).sendTransaction({
      account: oneTimeAccount(key),
      chain: network.bsc,
      to: deposit as Address,
      value,
    });
    await waitForReceipt(hash);
    await submitDepositTx(hash, deposit).catch(() => undefined);
    return save(
      {
        ...t,
        facts: { ...t.facts, forwardTx: hash, amountIn: value.toString() },
        updatedAt: Date.now(),
      },
      { waitMs: 15 * SECOND, detail: "Swap started" },
    );
  }

  const { status, raw } = await getStatus(deposit);
  switch (swapOutcome(status)) {
    case "success": {
      const zcashTx = payoutTxHash(raw);
      return save(
        applyEvent(t, "swap_succeeded", Date.now(), { facts: zcashTx ? { zcashTx } : {} }),
      );
    }
    case "refunded":
      return save(
        applyEvent(t, "swap_refunded", Date.now(), {
          note: "1Click refunded the one-time address.",
        }),
      );
    case "failed":
      return save(applyEvent(t, "fail", Date.now(), { error: `1Click reported ${status}.` }));
    default:
      return {
        transfer: t,
        waitMs: 15 * SECOND,
        detail: `1Click: ${status.toLowerCase().replaceAll("_", " ")}`,
      };
  }
}

/** Exit a rejected deposit back to the depositing wallet (the pool's ragequit). */
export async function ragequitOut(ctx: OutContext, t: OutTransfer): Promise<OutTransfer> {
  if (!t.facts.noteCommitment) throw new Error("This transfer has no note.");
  const receipt = await ctx.pool.rageQuit({ commitment: t.facts.noteCommitment as Hex });
  let next = applyEvent(t, "ragequit_sent", Date.now(), { facts: { ragequitTx: receipt.txHash } });
  if (receipt.status) next = applyEvent(next, "ragequit_confirmed", Date.now());
  await saveTransfer(ctx.vault, next);
  return next;
}
