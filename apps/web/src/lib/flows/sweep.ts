import {
  applyEvent,
  checkExitRecipient,
  isDelegatedEoaCode,
  needsSweep,
  resumeSignedSend,
  type Transfer,
} from "@underpass/core";
import { getAddress, type Address, type Hex } from "viem";
import type { OneTimeKey } from "../keys";
import { loadOneTimeKey, loadTransfers, saveTransfer } from "../transfers";
import type { Vault } from "../vault";
import { usdtBalance, usdtTransfer } from "../yield";
import { exitKnown } from "./exit";
import {
  broadcast,
  checkPlainSendGas,
  checkSignedSend,
  hasPendingTx,
  NOT_SIGNED,
  poolGasReserve,
  publicClient,
  rawNonce,
  readGasPrice,
  rebroadcast,
  signTransfer,
  transferGasReserve,
  waitForReceipt,
} from "./common";

export type SweepResult = { transfer: Transfer; status: "swept" | "pending" };

/**
 * Moves the BNB a refund, a ragequit or a failure left on a transfer's one-time address to an
 * address the user names. The address gets the same checks as a private exit: never another
 * one-time address or a pool contract, and never a contract that may not accept BNB. Like the forward into 1Click, the transfer is signed and saved before it is
 * broadcast, so calling this again after a reload checks on that same transfer instead of
 * signing a second one.
 */
export async function sweepOneTime(
  vault: Vault,
  t: Transfer,
  recipient?: string,
): Promise<SweepResult> {
  if (!needsSweep(t)) throw new Error("Nothing on this transfer's one-time address to recover.");
  const key = await loadOneTimeKey(vault, t.id);
  if (!key) throw new Error("The one-time key for this transfer is missing from the vault.");
  const { sweepTx, sweepRawTx, sweepRecipient } = t.facts;

  const check =
    sweepTx && sweepRawTx
      ? await checkSignedSend(key.address, sweepTx as Hex, sweepRawTx as Hex)
      : NOT_SIGNED;

  switch (resumeSignedSend(check)) {
    case "send":
      return send(vault, t, key, recipient);
    case "rebroadcast":
      if ((await rebroadcast(sweepRawTx as Hex)) === "dropped") {
        // The nonce is unused, so signing again with it is safe; only one can land.
        const nonce = rawNonce(sweepRawTx as Hex);
        return send(vault, clearSweep(t), key, sweepRecipient, nonce);
      }
      return { transfer: t, status: "pending" };
    case "wait":
      return { transfer: t, status: "pending" };
    case "track":
      return finish(vault, t);
    case "replaced": {
      // An earlier signing of this sweep was mined under another hash.
      if (t.facts.payToken === "USDT") {
        if ((await usdtBalance(key.address)) === 0n) return finish(vault, t);
      } else {
        const left = await publicClient.getBalance({ address: key.address });
        if (left <= (await transferGasReserve())) return finish(vault, t);
      }
      const cleared = clearSweep(t);
      await saveTransfer(vault, cleared);
      return { transfer: cleared, status: "pending" };
    }
    case "reverted": {
      await saveTransfer(vault, clearSweep(t));
      throw new Error("The recovery transaction reverted. Nothing moved; try again.");
    }
  }
}

async function send(
  vault: Vault,
  t: Transfer,
  key: OneTimeKey,
  recipient: string | undefined,
  /** The nonce of dropped bytes this signing replaces. */
  nonce?: number,
): Promise<SweepResult> {
  if (!recipient) throw new Error("Enter a BNB Chain address.");
  const check = checkExitRecipient(recipient, exitKnown(await loadTransfers(vault), vault.owner));
  if (!check.ok) throw new Error(check.reason);
  const to: Address = getAddress(recipient);
  const code = await publicClient.getCode({ address: to });
  if (code && code !== "0x" && !isDelegatedEoaCode(code)) {
    throw new Error("That address is a contract. Recover to a plain wallet address.");
  }
  // Something from this address is still in flight (a forward, a deposit): signing now would
  // race it for the nonce. Wait until it is mined.
  // A re-sign of dropped bytes skips this: those bytes may still sit in some node's mempool,
  // and the pinned nonce already keeps the two from both landing.
  if (nonce === undefined && (await hasPendingTx(key.address))) {
    throw new Error("A transaction from the one-time address is still pending. Try again shortly.");
  }
  const signed =
    t.facts.payToken === "USDT" && (await usdtBalance(key.address)) > 0n
      ? await signUsdtSweep(key, to, nonce)
      : await signBnbSweep(key, to, nonce);
  const recorded: Transfer = {
    ...t,
    facts: { ...t.facts, sweepTx: signed.hash, sweepRawTx: signed.raw, sweepRecipient: to },
    updatedAt: Date.now(),
  };
  await saveTransfer(vault, recorded);
  await broadcast(signed.raw);
  const receipt = await waitForReceipt(signed.hash).catch(() => null);
  if (receipt?.status !== "success") return { transfer: recorded, status: "pending" };
  return finish(vault, recorded);
}

/** The most gas a USDT transfer may use. */
const MAX_TOKEN_SEND_GAS = 150_000n;

/** All the BNB on the one-time address but the gas, at a price set now. */
async function signBnbSweep(key: OneTimeKey, to: Address, nonce?: number) {
  const [balance, gasPrice, estimated] = await Promise.all([
    publicClient.getBalance({ address: key.address }),
    readGasPrice(),
    // A delegated recipient can need more than a plain transfer's 21,000; never above 100,000.
    publicClient.estimateGas({ account: key.address, to, value: 1n }),
  ]);
  const gas = checkPlainSendGas(estimated);
  // Everything but the gas, at a price set now: a legacy send costs exactly that.
  const value = balance - gasPrice * gas;
  if (value <= 0n) throw new Error("Nothing left on the one-time address after gas.");
  // Sign, save, then send: a reload after this point finds the bytes and the hash.
  return signTransfer(key, to, value, undefined, {
    gasPrice,
    gas,
    ...(nonce === undefined ? {} : { nonce }),
  });
}

/**
 * All the USDT on the one-time address (a refunded or stranded USDT bridge out), paid for with
 * the BNB the relayer topped it up with. Any BNB dust stays behind.
 */
async function signUsdtSweep(key: OneTimeKey, to: Address, nonce?: number) {
  const amount = await usdtBalance(key.address);
  const call = usdtTransfer(to, amount);
  const [balance, gasPrice, gas] = await Promise.all([
    publicClient.getBalance({ address: key.address }),
    readGasPrice(),
    publicClient.estimateGas({ account: key.address, to: call.token, data: call.data }),
  ]);
  // A USDT transfer takes about 50,000 gas; more means the node is wrong.
  if (gas > MAX_TOKEN_SEND_GAS) {
    throw new Error(
      `The BNB Chain node asked for ${gas.toString()} gas for a USDT transfer. Nothing was sent.`,
    );
  }
  if (balance < gasPrice * gas) {
    throw new Error(
      "The one-time address has no BNB left for gas. Send it a little BNB (0.0001 is plenty), then recover again.",
    );
  }
  return signTransfer(key, call.token, 0n, call.data, {
    gasPrice,
    gas,
    ...(nonce === undefined ? {} : { nonce }),
  });
}

/** Forgets a signed sweep but keeps the recipient, so the next attempt pays the same place. */
function clearSweep(t: Transfer): Transfer {
  const facts = { ...t.facts };
  delete facts.sweepTx;
  delete facts.sweepRawTx;
  return { ...t, facts, updatedAt: Date.now() };
}

async function finish(vault: Vault, t: Transfer): Promise<SweepResult> {
  const next = applyEvent(t, "swept", Date.now(), {
    note: `${t.facts.payToken ?? "BNB"} recovered from the one-time address.`,
  });
  await saveTransfer(vault, next);
  return { transfer: next, status: "swept" };
}

export type Extra = { amount: bigint; token: "BNB" | "USDT" };

/**
 * Money left on a one-time address that the transfer no longer needs, for the user to move
 * out without ending the transfer: BNB a bridge in's address holds beyond what its pool note
 * needs (a pay link paid twice, or more than it asked for; gas for a later ragequit stays),
 * or the USDT a delivered USDT bridge out left behind (the quote takes slightly less than the
 * withdrawal). Null when there is nothing worth a transaction.
 */
export async function extraOnOneTime(t: Transfer): Promise<Extra | null> {
  const at = t.facts.oneTimeBscAddress as Address | undefined;
  if (!at) return null;
  if (t.facts.extraSweepTx && !(await extraSweepLost(at, t.facts.extraSweepTx as Hex))) return null;
  if (t.direction === "out") {
    if (t.facts.payToken !== "USDT" || t.step !== "delivered") return null;
    const amount = await usdtBalance(at);
    // Below a cent it isn't worth a transaction.
    return amount > 10n ** 16n ? { amount, token: "USDT" } : null;
  }
  if (!(t.facts.depositTx || t.facts.noteCommitment)) return null;
  // Until the deposit is mined, the balance still holds the money it is putting in the pool.
  if (!(await depositMined(t))) return null;
  const [balance, reserve, gas] = await Promise.all([
    publicClient.getBalance({ address: at }),
    poolGasReserve(),
    transferGasReserve(),
  ]);
  const extra = balance - reserve - gas;
  // Below a few cents it isn't worth a transaction.
  return extra > 10n ** 15n ? { amount: extra, token: "BNB" } : null;
}

/** True once the bridge in's pool deposit is mined, so its value has left the one-time address. */
async function depositMined(t: Transfer): Promise<boolean> {
  if (t.facts.noteCommitment) return true;
  const hash = t.facts.depositTx as Hex | undefined;
  if (!hash) return false;
  const receipt = await publicClient.getTransactionReceipt({ hash }).catch(() => null);
  return receipt?.status === "success";
}

/**
 * True when a recorded sweep of the extra never landed and is no longer waiting to: it was
 * never broadcast (the page closed first), was dropped, or reverted. The extra is then offered
 * again; a new signing uses the address's next nonce, so at most one of the two can land.
 */
async function extraSweepLost(at: Address, hash: Hex): Promise<boolean> {
  const receipt = await publicClient.getTransactionReceipt({ hash }).catch(() => null);
  if (receipt) return receipt.status !== "success";
  return !(await hasPendingTx(at));
}

/**
 * Moves what {@link extraOnOneTime} found to an address the user names, with the same
 * checks as any sweep. The transfer's step doesn't change; only the transaction is recorded.
 */
export async function sweepExtra(vault: Vault, t: Transfer, recipient: string): Promise<Transfer> {
  const key = await loadOneTimeKey(vault, t.id);
  if (!key) throw new Error("The one-time key for this transfer is missing from the vault.");
  const extra = await extraOnOneTime(t);
  if (!extra) throw new Error("There is nothing extra on the one-time address.");
  const check = checkExitRecipient(recipient, exitKnown(await loadTransfers(vault), vault.owner));
  if (!check.ok) throw new Error(check.reason);
  const to: Address = getAddress(recipient);
  const code = await publicClient.getCode({ address: to });
  if (code && code !== "0x" && !isDelegatedEoaCode(code)) {
    throw new Error("That address is a contract. Recover to a plain wallet address.");
  }
  if (await hasPendingTx(key.address)) {
    throw new Error("A transaction from the one-time address is still pending. Try again shortly.");
  }
  const signed =
    extra.token === "USDT"
      ? await signUsdtSweep(key, to)
      : await signTransfer(key, to, extra.amount);
  const recorded: Transfer = {
    ...t,
    facts: { ...t.facts, extraSweepTx: signed.hash, sweepRecipient: to },
    updatedAt: Date.now(),
  };
  await saveTransfer(vault, recorded);
  try {
    await broadcast(signed.raw);
  } catch (e) {
    // Nothing was sent: forget the record so the extra is offered again.
    await saveTransfer(vault, { ...t, updatedAt: Date.now() });
    throw e;
  }
  return recorded;
}
