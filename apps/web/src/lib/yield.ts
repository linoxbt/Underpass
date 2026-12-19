import {
  AddressSchema,
  HTTPClient,
  type EvmPoolSession,
  RelayerInteractor,
  type PendingNote,
  type PreparedTransaction,
  type WithdrawalRelayParams,
} from "@0xbow/privacy-pools-v2-sdk";
import {
  checkWithdrawQuote,
  MIN_QUOTE_LIFE_TO_RELAY_MS,
  parseRelayerFeeQuote,
  RelayerQuoteError,
  withdrawAmountFor,
} from "@underpass/core";
import {
  encodeFunctionData,
  erc20Abi,
  getAddress,
  hexToBigInt,
  isAddressEqual,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { publicClient } from "./flows/common";
import { network } from "./network";
import { ensureKeystore, type PoolSession } from "./pools";
import { loadRelayer } from "./relayer";

/*
 * USDT on BNB Chain through Privacy Pools. The Entrypoint has plain USDT switched off; USDT
 * goes in as ppUSDT, the pool's yield share over Aave, through its router. The router takes
 * USDT, mints shares and shields them as one note; a relayed withdrawal unwraps the shares
 * back to USDT for the recipient, in one transaction. ppUSDT is also the pool's busiest asset.
 */

/** Relayer calls that hang must not hold the pool account's lock. */
const RELAYER_TIMEOUT_MS = 30_000;
/** Slippage floor on the unwrap: the share price only rises (it is Aave yield), so 0.1%. */
const UNWRAP_SLIPPAGE_BPS = 10n;
const ATTEMPTS = 3;

function usdtPools() {
  const pools = network.privacyPools;
  if (!pools?.ppUsdt || !pools.usdt) throw new Error("USDT isn't available on this network.");
  return { ...pools, ppUsdt: pools.ppUsdt, usdt: pools.usdt };
}

/** The session's ppUSDT namespace, refused unless its router is the pinned one. */
export function usdtYield(pool: PoolSession) {
  const pools = usdtPools();
  // The builder makes an EVM session, which carries the yield namespaces; the shared type
  // doesn't say so.
  const y = (pool as unknown as EvmPoolSession).yieldFor(pools.ppUsdt);
  if (!y) throw new Error("The relayer doesn't serve ppUSDT right now.");
  if (!isAddressEqual(y.deployment.ppRouter, pools.contracts.ppRouter)) {
    throw new Error(
      `The relayer's ppUSDT router (${y.deployment.ppRouter}) is not the pinned ${pools.contracts.ppRouter}.`,
    );
  }
  if (!isAddressEqual(y.deployment.underlying, pools.usdt)) {
    throw new Error("The relayer's ppUSDT doesn't unwrap to BNB Chain USDT.");
  }
  return y;
}

export type PreparedUsdtDeposit = {
  pendingNote: PendingNote;
  approvals: PreparedTransaction[];
  tx: PreparedTransaction;
  /** Shares in the note. */
  shares: bigint;
  /** Most USDT the router may pull. */
  maxUsdtIn: bigint;
};

/**
 * Sizes and proves a deposit of at most `budget` USDT: the router mints as many ppUSDT shares
 * as the budget buys, less a sliver of headroom for the rate, and shields them as one note.
 */
export async function prepareUsdtDeposit(
  pool: PoolSession,
  budget: bigint,
): Promise<PreparedUsdtDeposit> {
  const pools = usdtPools();
  const y = usdtYield(pool);
  await ensureKeystore(pool);
  const sized = await y.deposit.sizeSharesForBudget(budget);
  if (sized.shares < pools.ppUsdtMinDepositShares) {
    throw new Error("That is below the pool's minimum USDT deposit.");
  }
  const prepared = await y.deposit.prepareYieldDeposit({
    value: sized.shares,
    maxUnderlyingIn: sized.maxUnderlyingIn,
  });
  checkUsdtDeposit(prepared, { router: pools.contracts.ppRouter, usdt: pools.usdt, budget });
  return {
    pendingNote: prepared.pendingNote,
    approvals: prepared.approvalTxs,
    tx: prepared.depositTx,
    shares: prepared.sharesValue,
    maxUsdtIn: prepared.maxUnderlyingIn,
  };
}

/** The SDK checks this too; checking here keeps a wrong target from ever reaching a wallet. */
export function checkUsdtDeposit(
  prepared: {
    depositTx: PreparedTransaction;
    approvalTxs: PreparedTransaction[];
    pendingNote: PendingNote;
    sharesValue: bigint;
    maxUnderlyingIn: bigint;
  },
  e: { router: Address; usdt: Address; budget: bigint },
): void {
  if (getAddress(prepared.depositTx.to) !== getAddress(e.router)) {
    throw new Error("The prepared deposit isn't addressed to the ppUSDT router.");
  }
  if (hexToBigInt(prepared.depositTx.value) !== 0n) {
    throw new Error("A USDT deposit shouldn't send BNB.");
  }
  if (prepared.maxUnderlyingIn > e.budget) {
    throw new Error("The prepared deposit may take more USDT than you entered.");
  }
  for (const a of prepared.approvalTxs) {
    if (getAddress(a.to) !== getAddress(e.usdt) || hexToBigInt(a.value) !== 0n) {
      throw new Error("A prepared approval isn't a USDT approval.");
    }
  }
  if (
    !prepared.pendingNote.isOwned ||
    hexToBigInt(prepared.pendingNote.value) !== prepared.sharesValue
  ) {
    throw new Error("The prepared note doesn't match the deposit.");
  }
  if (prepared.pendingNote.depositSecret === undefined) {
    throw new Error("The prepared note has no deposit secret; it couldn't be ragequit.");
  }
}

/** USDT the router may still pull from `owner`. */
export function usdtAllowance(owner: Address, client: Pick<PublicClient, "readContract">) {
  const pools = usdtPools();
  return client.readContract({
    address: pools.usdt,
    abi: erc20Abi,
    functionName: "allowance",
    args: [owner, pools.contracts.ppRouter],
  });
}

export function usdtBalance(
  address: Address,
  client: Pick<PublicClient, "readContract"> = publicClient,
) {
  return client.readContract({
    address: usdtPools().usdt,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [address],
  });
}

/** Calldata for a USDT transfer, and the token it goes to. */
export function usdtTransfer(to: Address, amount: bigint): { token: Address; data: Hex } {
  return {
    token: usdtPools().usdt,
    data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] }),
  };
}

type RelayerInfo = Awaited<ReturnType<typeof loadRelayer>>["info"];

let relayer: RelayerInteractor<Address> | undefined;
/** The SDK's own relayer client, with no retries: a relay sent twice is refused on chain. */
function relayerClient(info: RelayerInfo): RelayerInteractor<Address> {
  relayer ??= new RelayerInteractor<Address>({
    relayers: [info],
    httpClient: new HTTPClient({ timeout: RELAYER_TIMEOUT_MS, retryAttempts: 0 }),
    addressSchema: AddressSchema,
  });
  return relayer;
}

export type PreparedYieldRelay = {
  relayParams: WithdrawalRelayParams;
  changePendingNotes: PendingNote[];
  /** Fee in shares. */
  fee: bigint;
  /** Least USDT the recipient gets, bound into the router call. */
  minUsdtOut: bigint;
  /** The router's quote for the recipient's USDT, before the slippage floor. */
  quotedUsdtOut: bigint;
  expiresAt: number;
};

/**
 * Prepares a relayed withdrawal of a whole ppUSDT note to `recipient`, paid out as USDT. The
 * relayer takes its fee in shares on top of what the recipient gets, so the amount is the
 * note minus a fee estimate; the signed quote is then checked as for BNB. With `extraGas`
 * the relayer also sends the recipient a little BNB, enough for a token transfer.
 */
export async function prepareRelayedUsdtWithdraw(
  pool: PoolSession,
  note: { commitment: Hex; value: Hex },
  recipient: Address,
  opts: { minLifeMs: number; extraGas: boolean },
): Promise<PreparedYieldRelay> {
  const pools = usdtPools();
  const y = usdtYield(pool);
  const { info } = await loadRelayer();
  const client = relayerClient(info);
  const noteValue = BigInt(note.value);
  for (let attempt = 1; ; attempt++) {
    try {
      const estimate = await estimateFee(info.url, noteValue, recipient, opts.extraGas);
      const amount = withdrawAmountFor(noteValue, estimate);
      const q = await client.getWithdrawalQuote(info, {
        asset: pools.ppUsdt,
        amount: amount.toString(),
        recipient,
        extraGas: opts.extraGas,
        commit: true,
        inputs: 1,
      });
      const checked = checkWithdrawQuote(q, {
        noteValue,
        amount,
        recipient,
        asset: pools.ppUsdt,
        now: Date.now(),
        minLifeMs: opts.minLifeMs,
      });
      if (q.feeCommitment.extraGas !== opts.extraGas) {
        throw new RelayerQuoteError("The relayer's quote dropped the gas top-up.", false);
      }
      const sent = BigInt(q.amountSent);
      const prepared = await y.withdraw.prepareYieldWithdrawRelay({
        inputCommitments: [note.commitment],
        amount: sent,
        amountOut: sent,
        recipient,
        signedFeeCommitment: q.feeCommitment,
        extraGas: opts.extraGas,
        slippageBps: UNWRAP_SLIPPAGE_BPS,
      });
      if (
        !isAddressEqual(prepared.relayParams.processorAddress as Address, pools.contracts.ppRouter)
      ) {
        throw new Error("The prepared withdrawal doesn't go through the pinned ppUSDT router.");
      }
      return {
        relayParams: prepared.relayParams,
        changePendingNotes: prepared.changePendingNotes,
        fee: checked.fee,
        minUsdtOut: prepared.minUnderlyingOut,
        quotedUsdtOut: prepared.quotedUnderlyingOut,
        expiresAt: checked.expiresAt,
      };
    } catch (e) {
      if (e instanceof RelayerQuoteError && e.retryable && attempt < ATTEMPTS) continue;
      throw e;
    }
  }
}

/** True while the prepared quote still has time for the relay. */
export function yieldStillRelayable(p: PreparedYieldRelay, now = Date.now()): boolean {
  return p.expiresAt - now >= MIN_QUOTE_LIFE_TO_RELAY_MS;
}

/**
 * Sends a prepared ppUSDT withdrawal through the relayer and waits for it. Returns the
 * transaction hash and whether it succeeded; the note's spend and its change are picked up
 * by discovery, as for any other withdrawal.
 */
export async function relayUsdtWithdraw(
  pool: PoolSession,
  p: PreparedYieldRelay,
): Promise<{ txHash: Hex; status: boolean }> {
  const { info } = await loadRelayer();
  const txHash = await relayerClient(info).relayWithdrawal(info, p.relayParams);
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 180_000 });
  if (receipt.status !== "success") return { txHash, status: false };
  if (p.changePendingNotes.length) {
    await pool
      .addNotes(p.changePendingNotes.map((pendingNote) => ({ pendingNote, txHash })))
      .catch(() => undefined);
  }
  await pool.discoverNotes();
  return { txHash, status: true };
}

/** The relayer's fee for paying `amount` shares to `recipient`, without a signed commitment. */
async function estimateFee(url: string, amount: bigint, recipient: Address, extraGas: boolean) {
  const res = await fetch(`${url}/v1/quote/evm/${String(network.bsc.id)}/receive`, {
    method: "POST",
    signal: AbortSignal.timeout(RELAYER_TIMEOUT_MS),
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      asset: usdtPools().ppUsdt,
      commit: false,
      inputs: 1,
      recipient,
      extraGas,
      amount: amount.toString(),
    }),
  });
  if (!res.ok) {
    throw new RelayerQuoteError(`The relayer's fee quote failed: HTTP ${String(res.status)}`, true);
  }
  return parseRelayerFeeQuote(await res.json());
}
