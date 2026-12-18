import {
  applyEvent,
  bridgeInQuote,
  resumeSignedSend,
  createTransfer,
  shieldedPayoutAddress,
  newTransferId,
  swapOutcome,
  zatsToZecString,
  type InTransfer,
} from "@underpass/core";
import { hexToBigInt, type Hex } from "viem";
import { findDeposit, loadPoolActivity } from "../asp";
import {
  loadDepositRecord,
  prepareDeposit,
  recordDepositSent,
  restoreDepositSecret,
  settleDeposit,
  type DepositRecord,
} from "../deposit";
import { deriveOneTimeProtocolKeys, newOneTimeKey, type OneTimeKey } from "../keys";
import { network } from "../network";
import { getQuote, getStatus, OneClickError, submitDepositTx } from "../oneclick";
import { findNote, openPool, poolNotes, savePool, type PoolSession } from "../pools";
import { loadOneTimeKey, loadTransfer, saveOneTimeKey, saveTransfer } from "../transfers";
import type { Vault } from "../vault";
import {
  MINUTE,
  NOT_SIGNED,
  SECOND,
  broadcast,
  checkSignedSend,
  errorMessage,
  rebroadcast,
  signTransfer,
  oneTimeWallet,
  poolGasReserve,
  publicClient,
  type Advance,
} from "./common";

/** The slice of the Zcash wallet bridge in needs; the NoirWallet adapter provides it. */
export type ZcashSender = {
  shieldedAddress: string | null;
  transparentAddress: string | null;
  signAndSendTransaction(tx: {
    to: string;
    amount: string;
    fundingSource?: "shielded" | "transparent";
  }): Promise<string>;
};

export type InContext = { vault: Vault };

const poolName = (id: string) => `pool/in/${id}`;

/**
 * The one-time pool account that receives this transfer's BNB. Its keys come from the
 * one-time key signing the same payload the user's own account uses, so the note is
 * recoverable from the vault alone and is tied to no wallet the user has ever used.
 */
export async function openOneTimePool(vault: Vault, id: string): Promise<PoolSession> {
  const key = await loadOneTimeKey(vault, id);
  if (!key) throw new Error("The one-time key for this transfer is missing from the vault.");
  return openPool({
    owner: key.address,
    keys: await deriveOneTimeProtocolKeys(key, network.bsc.id),
    walletClient: oneTimeWallet(key),
    vault: { store: vault, name: poolName(id) },
  });
}

/**
 * Quote ZEC → exactly `depositWei` plus pool gas, paid to a fresh one-time BSC address.
 * Refunds go back to the shielded receivers of the user's address when 1Click takes it, else
 * to the transparent address (a refund is the only way a bridge in touches it).
 */
export async function startBridgeIn(
  ctx: InContext,
  input: { depositWei: bigint; zcash: ZcashSender },
): Promise<InTransfer> {
  const shielded = input.zcash.shieldedAddress
    ? shieldedPayoutAddress(input.zcash.shieldedAddress, network.network)
    : undefined;
  const refund = shielded ?? input.zcash.transparentAddress;
  if (!refund) throw new Error("Connect a Zcash wallet first.");
  const id = newTransferId();
  const key: OneTimeKey = newOneTimeKey();
  await saveOneTimeKey(ctx.vault, id, key);
  const bnbOutWei = input.depositWei + (await poolGasReserve());

  const ask = (zcashRefundTo: string) =>
    getQuote(
      bridgeInQuote({
        dry: false,
        now: Date.now(),
        bnbOutWei,
        oneTimeBscAddress: key.address,
        zcashRefundTo,
      }),
    );
  let q;
  try {
    q = await ask(refund);
  } catch (e) {
    // Only a refused refund address is worth retrying with the transparent one.
    const fallback = input.zcash.transparentAddress;
    const refundRefused = e instanceof OneClickError && /refund/i.test(e.message);
    if (!refundRefused || !fallback || fallback === refund) throw e;
    q = await ask(fallback);
  }
  if (!q.depositAddress) throw new Error("1Click returned no deposit address.");

  let t = createTransfer("in", network.network, id, Date.now(), {
    oneTimeBscAddress: key.address,
    noteValue: input.depositWei.toString(),
    amountOut: bnbOutWei.toString(),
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

/** The user approves the ZEC payment in NoirWallet, from their shielded balance. */
export async function fundBridgeIn(
  ctx: InContext,
  t: InTransfer,
  zcash: ZcashSender,
): Promise<InTransfer> {
  const deposit = t.facts.oneClickDepositAddress;
  const zats = t.facts.amountIn;
  if (t.step !== "funding" || !deposit || !zats)
    throw new Error("This transfer is not waiting for ZEC.");
  if (t.facts.oneClickDeadline && Date.parse(t.facts.oneClickDeadline) < Date.now()) {
    const expired = applyEvent(t, "quote_expired", Date.now(), {
      note: "The quote expired before ZEC was sent.",
    });
    await saveTransfer(ctx.vault, expired);
    return expired;
  }
  // Record the request before the wallet sees it: if the page reloads while NoirWallet sends,
  // the transfer looks for the payment at 1Click instead of offering to pay again.
  const asked: InTransfer = {
    ...t,
    facts: { ...t.facts, fundingRequestedAt: Date.now() },
    updatedAt: Date.now(),
  };
  await saveTransfer(ctx.vault, asked);
  let txid: string;
  try {
    txid = await zcash.signAndSendTransaction({
      to: deposit,
      amount: zatsToZecString(BigInt(zats)),
      fundingSource: "shielded",
    });
  } catch (e) {
    // The wallet refused or failed before sending; the user may try again.
    const facts = { ...asked.facts };
    delete facts.fundingRequestedAt;
    await saveTransfer(ctx.vault, { ...asked, facts, updatedAt: Date.now() });
    throw e;
  }
  await submitDepositTx(txid, deposit).catch(() => undefined);
  const next = applyEvent(asked, "zec_sent", Date.now(), { facts: { zcashTx: txid } });
  await saveTransfer(ctx.vault, next);
  return next;
}

/** How long after a wallet request the app keeps checking 1Click before offering to pay again. */
export const FUNDING_CHECK_MS = 20 * 60_000;

/** Whether the wallet was asked to pay recently enough that paying again could pay twice. */
export function fundingInFlight(t: InTransfer, now = Date.now()): boolean {
  const at = t.facts.fundingRequestedAt;
  return at !== undefined && now - at < FUNDING_CHECK_MS;
}

export async function advanceBridgeIn(ctx: InContext, t: InTransfer): Promise<Advance<InTransfer>> {
  const save = async (next: InTransfer, extra: Omit<Advance<InTransfer>, "transfer"> = {}) => {
    await saveTransfer(ctx.vault, next);
    return { transfer: next, ...extra };
  };
  try {
    switch (t.step) {
      case "funding": {
        // A payment the app didn't see (sent before a reload, or from another wallet) still
        // reaches 1Click; once 1Click has it, the transfer moves on and won't ask again.
        const deposit = t.facts.oneClickDepositAddress;
        if (!deposit) throw new Error("This transfer has no 1Click deposit address.");
        const { status } = await getStatus(deposit);
        if (status !== "PENDING_DEPOSIT") {
          return save(
            applyEvent(t, "zec_sent", Date.now(), { note: `1Click has the ZEC (${status}).` }),
          );
        }
        // Long past the quote's deadline with nothing paid: retire it. A payment that still
        // arrives that late is refunded by 1Click to the refund address.
        const deadline = t.facts.oneClickDeadline ? Date.parse(t.facts.oneClickDeadline) : NaN;
        if (!fundingInFlight(t) && Date.now() > deadline + 60 * MINUTE) {
          return save(
            applyEvent(t, "quote_expired", Date.now(), {
              note: "The quote expired before ZEC was sent.",
            }),
          );
        }
        return {
          transfer: t,
          waitMs: 30 * SECOND,
          detail: fundingInFlight(t) ? "Looking for your ZEC at 1Click" : "Waiting for your ZEC",
        };
      }

      case "swapping": {
        const deposit = t.facts.oneClickDepositAddress;
        if (!deposit) throw new Error("This transfer has no 1Click deposit address.");
        const { status } = await getStatus(deposit);
        switch (swapOutcome(status)) {
          case "success":
            return save(applyEvent(t, "swap_succeeded", Date.now()));
          case "refunded":
            return save(
              applyEvent(t, "swap_refunded", Date.now(), { note: "1Click refunded the ZEC." }),
            );
          case "failed":
            return save(applyEvent(t, "fail", Date.now(), { error: `1Click reported ${status}.` }));
          default:
            return {
              transfer: t,
              waitMs: 20 * SECOND,
              detail: `1Click: ${status.toLowerCase().replaceAll("_", " ")}`,
            };
        }
      }

      case "received":
      case "depositing":
        return await depositIn(ctx, t, save);

      case "awaiting_asp": {
        const pool = await openOneTimePool(ctx.vault, t.id);
        await pool.discoverNotes();
        // Discovery rebuilds notes without their deposit secret; put it back from the record.
        const record = await loadDepositRecord(ctx.vault, t.id);
        if (record) await restoreDepositSecret(pool, record.pendingNote);
        await savePool(pool, { store: ctx.vault, name: poolName(t.id) });
        const note = t.facts.noteCommitment
          ? await findNote(pool, t.facts.noteCommitment)
          : (await poolNotes(pool))[0];
        const facts = note && !t.facts.noteCommitment ? { noteCommitment: note.commitment } : {};
        if (note?.status === "ACTIVE")
          return save(applyEvent(t, "asp_approved", Date.now(), { facts }));
        if (note?.status === "REJECTED")
          return save(applyEvent(t, "asp_rejected", Date.now(), { facts }));
        return { transfer: t, waitMs: MINUTE, detail: "Waiting for the ASP to review the deposit" };
      }

      default:
        return { transfer: t };
    }
  } catch (e) {
    // A step may have saved progress (a signed send, say) before it threw; fail from that copy,
    // or the saved facts are overwritten and the retry can't find them.
    const latest = ((await loadTransfer(ctx.vault, t.id)) as InTransfer | undefined) ?? t;
    // A 1Click outage that outlasted the client's own retries: wait and try this step again.
    if (e instanceof OneClickError && e.retryable) {
      return { transfer: latest, waitMs: MINUTE, detail: `${e.message} Retrying in a minute.` };
    }
    return save(applyEvent(latest, "fail", Date.now(), { error: errorMessage(e) }));
  }
}

/** Exit a rejected bridge-in deposit to the one-time address (the only place it can go). */
export async function ragequitIn(ctx: InContext, t: InTransfer): Promise<InTransfer> {
  if (!t.facts.noteCommitment) throw new Error("This transfer has no note.");
  const pool = await openOneTimePool(ctx.vault, t.id);
  await pool.discoverNotes();
  const record = await loadDepositRecord(ctx.vault, t.id);
  if (record) await restoreDepositSecret(pool, record.pendingNote);
  const receipt = await pool.rageQuit({ commitment: t.facts.noteCommitment as `0x${string}` });
  let next = applyEvent(t, "ragequit_sent", Date.now(), { facts: { ragequitTx: receipt.txHash } });
  if (receipt.status) next = applyEvent(next, "ragequit_confirmed", Date.now());
  await savePool(pool, { store: ctx.vault, name: poolName(t.id) });
  await saveTransfer(ctx.vault, next);
  return next;
}

/**
 * What the one-time address can put in the pool: the quoted amount, or less if gas has risen
 * since the quote and the arrival no longer covers it. `null` if what is left after gas is
 * under the pool minimum. `reserve` is the same gas allowance the quote added.
 */
export function depositAmount(balance: bigint, quoted: bigint, reserve: bigint): bigint | null {
  const min = network.privacyPools?.nativeMinDepositWei ?? 0n;
  const spendable = balance - reserve;
  const amount = spendable < quoted ? spendable : quoted;
  return amount >= min && amount > 0n ? amount : null;
}

type Save = (
  n: InTransfer,
  extra?: Omit<Advance<InTransfer>, "transfer">,
) => Promise<Advance<InTransfer>>;

/**
 * Bridge in's pool deposit, made by the one-time key. Prepared and saved first (see
 * `lib/deposit.ts`), then signed and saved, then broadcast, so a reload at any point resumes
 * the same deposit instead of starting a second one or losing the note's deposit secret.
 */
async function depositIn(ctx: InContext, t: InTransfer, save: Save): Promise<Advance<InTransfer>> {
  const key = await loadOneTimeKey(ctx.vault, t.id);
  if (!key) throw new Error("The one-time key for this transfer is missing from the vault.");
  const value = BigInt(t.facts.noteValue ?? "0");
  const pool = await openOneTimePool(ctx.vault, t.id);
  let record = await loadDepositRecord(ctx.vault, t.id);

  if (!record) {
    const [balance, latest, pending] = await Promise.all([
      publicClient.getBalance({ address: key.address }),
      publicClient.getTransactionCount({ address: key.address }),
      publicClient.getTransactionCount({ address: key.address, blockTag: "pending" }),
    ]);
    if (pending > latest) {
      return { transfer: t, waitMs: 15 * SECOND, detail: "Registering the pool keystore" };
    }
    if (balance === 0n) {
      return { transfer: t, waitMs: 15 * SECOND, detail: "Waiting for the BNB to arrive" };
    }
    const amount = depositAmount(balance, value, await poolGasReserve());
    if (amount === null) {
      throw new Error(
        "The BNB that arrived doesn't cover the pool minimum plus gas. It is still on the " +
          "one-time address; retry when gas is cheaper.",
      );
    }
    // Registers the one-time keystore if needed, proves the deposit and saves the note.
    record = await prepareDeposit(ctx.vault, t.id, pool, amount);
  }

  if (t.step === "received") {
    const check =
      record.txHash && record.rawTx
        ? await checkSignedSend(key.address, record.txHash, record.rawTx)
        : NOT_SIGNED;
    switch (resumeSignedSend(check)) {
      case "send": {
        const signed = await signTransfer(
          key,
          record.tx.to,
          hexToBigInt(record.tx.value),
          record.tx.data,
        );
        record = await recordDepositSent(ctx.vault, t.id, record, signed.hash, signed.raw);
        await broadcast(signed.raw);
        return save(
          applyEvent(t, "deposit_sent", Date.now(), { facts: { depositTx: signed.hash } }),
          { waitMs: 15 * SECOND, detail: "Pool deposit sent" },
        );
      }
      case "rebroadcast":
        if ((await rebroadcast(record.rawTx as Hex)) === "dropped") {
          // The nonce is unused, so signing again with it is safe; only one can land.
          const cleared: DepositRecord = { pendingNote: record.pendingNote, tx: record.tx };
          await ctx.vault.put(`deposit/${t.id}`, cleared);
          return { transfer: t, waitMs: SECOND, detail: "Signing the pool deposit again" };
        }
        return { transfer: t, waitMs: 15 * SECOND, detail: "Pool deposit sent again" };
      case "wait":
        return { transfer: t, waitMs: 15 * SECOND, detail: "Pool deposit pending on BNB Chain" };
      case "replaced": {
        // An earlier signing of this deposit landed under another hash; the snapshot has it.
        const onChain = findDeposit(await loadPoolActivity(), record.pendingNote.commitment as Hex);
        if (!onChain) {
          return { transfer: t, waitMs: MINUTE, detail: "Looking for the pool deposit" };
        }
        record = await recordDepositSent(ctx.vault, t.id, record, onChain.txHash);
        break;
      }
      case "track":
      case "reverted":
        break;
    }
    t = applyEvent(t, "deposit_sent", Date.now(), {
      facts: { depositTx: record.txHash as Hex },
    });
    await saveTransfer(ctx.vault, t);
  }

  const r = await settleDeposit(pool, record);
  switch (r.state) {
    case "pending":
      return { transfer: t, waitMs: 15 * SECOND, detail: "Pool deposit pending on BNB Chain" };
    case "reverted":
      return save(applyEvent(t, "fail", Date.now(), { error: "The pool deposit reverted." }));
    case "confirmed":
      await savePool(pool, { store: ctx.vault, name: poolName(t.id) });
      return save(
        applyEvent(t, "deposit_confirmed", Date.now(), {
          facts: {
            noteCommitment: r.commitment,
            poolLabel: r.label,
            noteValue: r.value.toString(),
          },
        }),
      );
  }
}
