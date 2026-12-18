import {
  applyEvent,
  resumeInDeposit,
  bridgeInQuote,
  createTransfer,
  newTransferId,
  swapOutcome,
  zatsToZecString,
  type InTransfer,
} from "@underpass/core";
import { hexToBigInt, numberToHex, type Address } from "viem";
import { deriveOneTimeProtocolKeys, newOneTimeKey, type OneTimeKey } from "../keys";
import { network } from "../network";
import { getQuote, getStatus, OneClickError, submitDepositTx } from "../oneclick";
import {
  ensureKeystore,
  findNote,
  openPool,
  poolNotes,
  savePool,
  type PoolSession,
} from "../pools";
import { loadOneTimeKey, saveOneTimeKey, saveTransfer } from "../transfers";
import type { Vault } from "../vault";
import {
  MINUTE,
  SECOND,
  errorMessage,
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

function nativeAsset(): Address {
  const pools = network.privacyPools;
  if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
  return pools.nativeAsset;
}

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
 * Refunds go back to the user's shielded address when 1Click takes it, else transparent.
 */
export async function startBridgeIn(
  ctx: InContext,
  input: { depositWei: bigint; zcash: ZcashSender },
): Promise<InTransfer> {
  const refund = input.zcash.shieldedAddress ?? input.zcash.transparentAddress;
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
  const txid = await zcash.signAndSendTransaction({
    to: deposit,
    amount: zatsToZecString(BigInt(zats)),
    fundingSource: "shielded",
  });
  await submitDepositTx(txid, deposit).catch(() => undefined);
  const next = applyEvent(t, "zec_sent", Date.now(), { facts: { zcashTx: txid } });
  await saveTransfer(ctx.vault, next);
  return next;
}

export async function advanceBridgeIn(ctx: InContext, t: InTransfer): Promise<Advance<InTransfer>> {
  const save = async (next: InTransfer, extra: Omit<Advance<InTransfer>, "transfer"> = {}) => {
    await saveTransfer(ctx.vault, next);
    return { transfer: next, ...extra };
  };
  try {
    switch (t.step) {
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

      case "received": {
        const key = await loadOneTimeKey(ctx.vault, t.id);
        if (!key) throw new Error("The one-time key for this transfer is missing from the vault.");
        const value = BigInt(t.facts.noteValue ?? "0");
        const pool = await openOneTimePool(ctx.vault, t.id);
        await pool.discoverNotes();
        const existing = (await poolNotes(pool))[0];
        const [balance, latest, pending] = await Promise.all([
          publicClient.getBalance({ address: key.address }),
          publicClient.getTransactionCount({ address: key.address }),
          publicClient.getTransactionCount({ address: key.address, blockTag: "pending" }),
        ]);
        const noteFacts = (n: NonNullable<typeof existing>) => ({
          noteCommitment: n.commitment,
          poolLabel: n.label.toString(),
          noteValue: hexToBigInt(n.value).toString(),
        });
        switch (
          resumeInDeposit({
            hasNote: Boolean(existing),
            pendingTx: pending > latest,
            balance,
            depositWei: value,
          })
        ) {
          case "wait":
            return {
              transfer: t,
              waitMs: 15 * SECOND,
              detail:
                pending > latest
                  ? "Pool deposit pending on BNB Chain"
                  : "Waiting for the BNB to arrive",
            };
          case "record": {
            // The deposit went through before a reload: record it instead of waiting for BNB
            // that is already in the pool.
            const note = existing as NonNullable<typeof existing>;
            let next = applyEvent(t, "deposit_sent", Date.now(), {
              note: "Found the deposit already made before a reload.",
            });
            next = applyEvent(next, "deposit_confirmed", Date.now(), { facts: noteFacts(note) });
            await savePool(pool, { store: ctx.vault, name: poolName(t.id) });
            return save(next);
          }
          case "deposit":
            break;
        }
        await ensureKeystore(pool);
        const receipt = await pool.deposit({ tokenId: nativeAsset(), value: numberToHex(value) });
        let next = applyEvent(t, "deposit_sent", Date.now(), {
          facts: { depositTx: receipt.txHash },
        });
        if (!receipt.status) {
          return save(
            applyEvent(next, "fail", Date.now(), { error: "The pool deposit reverted." }),
          );
        }
        await pool.discoverNotes();
        const note = (await poolNotes(pool))[0];
        next = applyEvent(next, "deposit_confirmed", Date.now(), {
          facts: note ? noteFacts(note) : {},
        });
        await savePool(pool, { store: ctx.vault, name: poolName(t.id) });
        return save(next);
      }

      case "awaiting_asp": {
        const pool = await openOneTimePool(ctx.vault, t.id);
        await pool.discoverNotes();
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
    // A 1Click outage that outlasted the client's own retries: wait and try this step again.
    if (e instanceof OneClickError && e.retryable) {
      return { transfer: t, waitMs: MINUTE, detail: `${e.message} Retrying in a minute.` };
    }
    return save(applyEvent(t, "fail", Date.now(), { error: errorMessage(e) }));
  }
}

/** Exit a rejected bridge-in deposit to the one-time address (the only place it can go). */
export async function ragequitIn(ctx: InContext, t: InTransfer): Promise<InTransfer> {
  if (!t.facts.noteCommitment) throw new Error("This transfer has no note.");
  const pool = await openOneTimePool(ctx.vault, t.id);
  const receipt = await pool.rageQuit({ commitment: t.facts.noteCommitment as `0x${string}` });
  let next = applyEvent(t, "ragequit_sent", Date.now(), { facts: { ragequitTx: receipt.txHash } });
  if (receipt.status) next = applyEvent(next, "ragequit_confirmed", Date.now());
  await savePool(pool, { store: ctx.vault, name: poolName(t.id) });
  await saveTransfer(ctx.vault, next);
  return next;
}
