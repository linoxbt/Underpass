"use client";

import {
  crowdFor,
  checkExitRecipient,
  ANONYMITY_GATE_DEFAULTS,
  BNB_DECIMALS,
  HOLD_DEFAULTS,
  canBridge,
  formatAmount,
  isTerminal,
  MAX_SPLIT_PARTS,
  MAX_SPLIT_RECIPIENTS,
  maxSplitParts,
  splitProblem,
  parseAmount,
  ZEC_DECIMALS,
  orchardRefundAddress,
  RELEASE_DELAY,
  shieldedPayoutAddress,
  type Transfer,
} from "@underpass/core";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { erc20Abi } from "viem";
import { useAccount, useBalance, useGasPrice, useReadContract, useSwitchChain } from "wagmi";
import { BnbIcon, ZecIcon } from "@/components/app/chain-icons";
import { StageBar, StepBadge, Timeline } from "@/components/app/timeline";
import { NotifyToggle, useNotifyState } from "@/components/app/notify-toggle";
import { TransferActions } from "@/components/app/transfer-actions";
import { estimateBridgeIn, estimateBridgeOut, USDT_ROUND_TRIP_BPS } from "@/lib/estimate";
import { evidenceRows } from "@/lib/evidence";
import { exitKnown } from "@/lib/flows/exit";
import { createPayLink, startBridgeIn, TransparentRefundNeeded } from "@/lib/flows/in";
import { groupPayAvailable, POCKET_MIN_ZAT, startPocket } from "@/lib/flows/group";
import { draftMayHaveDeposited, holdAvailable, startBridgeOut } from "@/lib/flows/out";
import {
  ago,
  between,
  cleanAmountInput,
  duration,
  fmtZec,
  fmtOutIn,
  inTitle,
  short,
} from "@/lib/format";
import { watchable } from "@/lib/notify";
import { plainError } from "@/lib/errors";
import { network } from "@/lib/network";
import { atAmount, sizesOf, usePoolNumbers } from "@/lib/pool-stats";
import { AmountPresets, RareAmount } from "@/components/app/crowd";
// The fee alone needs no Privacy Pools SDK: read it from the SDK-free half of the relayer code.
import { relayerFeeBps } from "@/lib/relayer-details";
import { useSession } from "@/lib/session";
import { groupAttention, listed } from "@/lib/split-view";
import { useProving } from "@/lib/use-proving";
import { useSendTx } from "@/lib/use-send-tx";
import { transfersOnDevice, useLockedTransferCount } from "@/lib/use-stored-transfers";
import {
  useConnectZcash,
  useShieldedBalance,
  useZcashWallet,
  useZcashWrongNetwork,
} from "@/lib/zcash";
import { Roll } from "@/components/landing/roll";
import { KeptBalance, MoneyStages, PrivacyPath } from "@/components/app/kept";

type Dir = "out" | "in";

/** Gas for a first keystore registration plus a pool deposit, rounded well up. */
const GAS_BUDGET = 2_000_000n;
const MIN_GAS_ROOM_WEI = 5n * 10n ** 14n;
/** Kept back from a Max bridge in for the Zcash payment's own network fee. */
const ZEC_FEE_ROOM = 20_000n;
/** A wallet balance string cut to the 8 decimals ZEC has. */
const trimZec = (b: string) => {
  const [w = "0", f = ""] = b.trim().split(".");
  return f ? `${w}.${f.slice(0, 8)}` : w;
};
const bigMax = (a: bigint, b: bigint) => (a > b ? a : b);
/**
 * Least USDT a bridge out takes. The pool's minimum is 10 ppUSDT shares, and a share is worth
 * a little over 1 USDT (Aave yield), so 11 USDT clears it with room as the share price rises.
 */
const USDT_MIN = 11n * 10n ** 18n;
/** Whether the network offers USDT pay-in (the pool's ppUSDT share and plain USDT). */
const usdtOffered = Boolean(network.privacyPools?.ppUsdt && network.privacyPools.usdt);

/** How often the rate refreshes, and how old it may be when a bridge out starts. */
const QUOTE_REFRESH_MS = 45_000;
const QUOTE_MAX_AGE_MS = 120_000;

export default function BridgePage() {
  return (
    <Suspense>
      <Bridge />
    </Suspense>
  );
}

const firstLine = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Bridge() {
  const params = useSearchParams();
  const router = useRouter();
  const dir: Dir = params.get("dir") === "in" ? "in" : "out";
  // Once started, a transfer's progress stays on this page (`t=`), like any bridge.
  const flipTo = (d: Dir) => () => router.replace(`/app/keep?dir=${d}`);
  const watch = (id: string, d: Dir = dir) => router.replace(`/app/keep?dir=${d}&t=${id}`);

  const s = useSession();
  const z = useZcashWallet();
  const connectZcash = useConnectZcash();
  const zcashWrongNetwork = useZcashWrongNetwork();
  const zecBalance = useShieldedBalance();
  const { address, isConnected, chainId } = useAccount();
  const { switchChain, isPending: switching } = useSwitchChain();
  const { openConnectModal } = useConnectModal();
  const balance = useBalance({ address, chainId: network.bsc.id, query: { enabled: isConnected } });
  const gasPrice = useGasPrice({ chainId: network.bsc.id, query: { enabled: isConnected } });
  const sendTx = useSendTx();
  const proving = useProving();

  // 0.02 BNB is the pool's most common size, so it waits least and hides among the most deposits.
  const [amount, setAmount] = useState("0.02");
  /** Bridge in: the ZEC the user typed, while it sets the BNB amount. */
  const [zecText, setZecText] = useState<string | null>(null);
  /** Bridge in: the ZEC cost of a known BNB amount, to turn typed ZEC into BNB. */
  const [inRate, setInRate] = useState<{ zats: bigint; wei: bigint } | null>(null);
  /** The Zcash recipient as typed; null until touched, when it shows NoirWallet's address. */
  const [recipient, setRecipient] = useState<string | null>(null);
  const [hold, setHold] = useState(false);
  const [fast, setFast] = useState(false);
  /** Bridge out in parts: how many, and the shielded addresses after the first. */
  const [split, setSplit] = useState(false);
  // Amount, then Check; signing is the third step. A change of direction starts at Amount again.
  const [stageAt, setStageAt] = useState<{ dir: Dir; stage: "amount" | "check" }>({
    dir,
    stage: "amount",
  });
  const stage = stageAt.dir === dir ? stageAt.stage : "amount";
  const setStage = (next: "amount" | "check") => setStageAt({ dir, stage: next });
  // Bridge in by pay link: someone else pays the ZEC, so this side needs no Zcash wallet.
  const [byLinkChoice, setByLink] = useState(false);
  // Bridge in to a Pocket: the ZEC stays on NEAR's private shard until the user spends it.
  const [pocketChoice, setPocket] = useState(false);
  const [parts, setParts] = useState(3);
  const [moreTo, setMoreTo] = useState<string[]>([]);
  const poolNumbers = usePoolNumbers();
  /** Bridge in without NoirWallet: refunds go to a pasted shielded address. */
  const [refundTo, setRefundTo] = useState("");
  /** Bridge in: exit the note privately to this address on its own. */
  const [deliverTo, setDeliverTo] = useState("");
  const [asUsdt, setAsUsdt] = useState(false);
  /** Bridge out paid in USDT instead of BNB. */
  const [payUsdt, setPayUsdt] = useState(false);
  const usdtBal = useReadContract({
    address: network.privacyPools?.usdt ?? undefined,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: network.bsc.id,
    query: { enabled: isConnected && usdtOffered && Boolean(address) },
  });
  const [quoted, setQuoted] = useState<{
    key: string;
    zec?: bigint;
    /** Bridge out: the BNB the estimate swapped, for the rate floor. */
    swapIn?: bigint;
    seconds?: number | null;
    err?: string;
    /** When the estimate came back. */
    at?: number;
  } | null>(null);
  // Rates move: refresh the estimate while the tab is visible, so the floor set at the start
  // of a bridge out is never an old rate.
  const [refreshTick, setRefreshTick] = useState(() => Date.now());
  useEffect(() => {
    const bump = () => {
      if (document.visibilityState === "visible") setRefreshTick(Date.now());
    };
    const id = window.setInterval(bump, QUOTE_REFRESH_MS);
    document.addEventListener("visibilitychange", bump);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", bump);
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Set when bridge in can only refund to the public t-address; the user chooses in the card.
  const [refundAsk, setRefundAsk] = useState<string | null>(null);
  const refundDialog = useRef<HTMLDivElement>(null);
  // The question appears below the button that asked it: move focus there so it is heard.
  useEffect(() => {
    if (refundAsk) refundDialog.current?.focus();
  }, [refundAsk]);
  const [feeBps, setFeeBps] = useState<number | null>(null);
  useEffect(() => {
    if (!canBridge(network)) return;
    relayerFeeBps().then(setFeeBps, () => setFeeBps(null));
  }, []);

  // USDT is only paid in on the way to Zcash: on a change of direction a USDT amount like
  // "25" would read as 25 BNB, so the choice and its amount reset. Done during render, so the
  // back button resets it too.
  const [seenDir, setSeenDir] = useState(dir);
  if (seenDir !== dir) {
    setSeenDir(dir);
    if (payUsdt) {
      setPayUsdt(false);
      setAmount("0.02");
    }
  }

  const wei = parseAmount(amount, BNB_DECIMALS);
  const usdtIn = dir === "out" && payUsdt;
  // The rule counts only later deposits at least this large, so the wait and the crowd depend
  // on the amount: a rare size waits longer and hides among fewer.
  const sized = atAmount(usdtIn ? poolNumbers?.ppUsdt : poolNumbers?.bnb, wei);
  /** BNB deposits by size: how many share an amount exactly, the hardest to tell apart. */
  const bnbSizes = sizesOf(poolNumbers?.bnb);
  const same = bnbSizes && wei !== null && !usdtIn ? crowdFor(bnbSizes, wei).same : null;
  const inUnit = usdtIn ? "USDT" : "BNB";
  const min = usdtIn ? USDT_MIN : (network.privacyPools?.nativeMinDepositWei ?? 0n);
  const amountOk = wei !== null && wei >= min;
  // Leave room for the keystore registration and the deposit's gas: twice a generous gas
  // budget at today's price, and never less than 0.0005 BNB. The wallet still estimates each
  // transaction itself; this only keeps the form from offering an amount that can't be sent.
  const gasRoom = bigMax((gasPrice.data ?? 0n) * GAS_BUDGET * 2n, MIN_GAS_ROOM_WEI);
  // Paid in USDT, the BNB only pays gas; the USDT is checked against its own balance.
  const noGas = usdtIn && balance.data !== undefined && balance.data.value < gasRoom;
  const insufficient =
    dir === "out" &&
    wei !== null &&
    (usdtIn
      ? usdtBal.data !== undefined && wei > usdtBal.data
      : balance.data !== undefined && wei + gasRoom > balance.data.value);
  const maxOut = usdtIn
    ? (usdtBal.data ?? 0n)
    : balance.data && balance.data.value > gasRoom
      ? balance.data.value - gasRoom
      : 0n;
  // A distinctive amount pairs a deposit with its withdrawal; round amounts blend in. Bridge
  // out requires them: its withdrawal is the deposit less a fee, so the amount carries over.
  const roundGrid = usdtIn ? 10n ** 18n : 10n ** 16n;
  const distinctive = wei !== null && amountOk && wei % roundGrid !== 0n;

  // Untouched, the field shows the connected NoirWallet's address as its value, in plain view;
  // once edited (even cleared) only what is in the field counts.
  const to = recipient ?? z.shieldedAddress ?? "";
  const payout = useMemo(() => {
    if (!to) return { address: null, bad: false };
    try {
      return { address: shieldedPayoutAddress(to, network.network), bad: false };
    } catch {
      return { address: null, bad: true };
    }
  }, [to]);
  const byLink = dir === "in" && byLinkChoice;
  const pocketOn = dir === "in" && pocketChoice && !byLink && groupPayAvailable;
  const pocketZat = pocketOn ? parseAmount(zecText ?? "", ZEC_DECIMALS) : null;
  const splitMost = wei === null ? 1 : maxSplitParts(wei);
  const splitOn = dir === "out" && split && !usdtIn;
  const splitParts = Math.min(parts, Math.max(2, splitMost));
  const splitTo = parseSplitTo(moreTo);
  const splitErr = !splitOn
    ? null
    : splitTo.bad
      ? "Shielded addresses only"
      : !payout.address || !splitTo.addresses || wei === null
        ? null
        : splitProblem(wei, splitParts, [payout.address, ...splitTo.addresses]);
  const refund = useMemo(() => {
    if (!refundTo) return { address: null, bad: false };
    try {
      // A pasted refund address has no transparent fallback: it must be one 1Click refunds to.
      return { address: orchardRefundAddress(refundTo, network.network), bad: false };
    } catch {
      return { address: null, bad: true };
    }
  }, [refundTo]);
  const delivery = useMemo(() => {
    if (!deliverTo) return { address: null, bad: false, reason: null };
    const c = checkExitRecipient(deliverTo, exitKnown(s.transfers, s.owner));
    return c.ok
      ? { address: deliverTo, bad: false, reason: c.warning ?? null }
      : { address: null, bad: true, reason: c.reason };
  }, [deliverTo, s.transfers, s.owner]);
  // A quote belongs to the inputs it was asked for; a stale one is simply not shown. Estimates
  // use throwaway addresses, so they need no wallet and reveal none.
  const quoteKey = `${dir}|${inUnit}|${String(wei)}`;
  const current = quoted?.key === quoteKey ? quoted : null;
  const quote =
    current?.zec !== undefined ? { zec: current.zec, seconds: current.seconds ?? null } : null;
  const quoteErr = current?.err ?? null;

  useEffect(() => {
    if (!amountOk || wei === null || !canBridge(network)) return;
    let live = true;
    const h = window.setTimeout(() => {
      const q =
        dir === "out"
          ? estimateBridgeOut(wei, inUnit).then((r) => ({
              zec: r.zecOut,
              swapIn: r.swapIn,
              seconds: r.seconds,
            }))
          : estimateBridgeIn(wei).then((r) => ({ zec: r.zecIn, seconds: r.seconds }));
      q.then((r) => {
        if (!live) return;
        setQuoted({ key: quoteKey, ...r, at: Date.now() });
        if (dir === "in") setInRate({ zats: BigInt(r.zec), wei });
      }).catch((e: unknown) => live && setQuoted({ key: quoteKey, err: firstLine(e) }));
    }, 450);
    return () => {
      live = false;
      window.clearTimeout(h);
    };
  }, [dir, wei, amountOk, quoteKey, inUnit, refreshTick]);
  const quoteFresh = current?.at !== undefined && refreshTick - current.at < QUOTE_MAX_AGE_MS;

  // Bridge in: a reference rate, so a ZEC amount can be typed before any BNB amount is quoted.
  useEffect(() => {
    if (dir !== "in" || inRate || !canBridge(network)) return;
    let live = true;
    const ref = 5n * 10n ** 16n;
    estimateBridgeIn(ref)
      .then((r) => live && setInRate({ zats: BigInt(r.zecIn), wei: ref }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [dir, inRate]);
  const zecForWei = (w: bigint) =>
    inRate && inRate.wei > 0n ? (w * inRate.zats) / inRate.wei : null;
  // The BNB amount is what the pool sees, so typed ZEC becomes the round BNB amount it covers.
  const typeZec = (raw: string) => {
    const v = cleanAmountInput(raw);
    setZecText(v);
    setErr(null);
    const zats = parseAmount(v, ZEC_DECIMALS);
    if (zats === null) return setAmount(v === "" ? "" : "x");
    if (!inRate || inRate.zats === 0n) return setAmount("");
    const w = (zats * inRate.wei) / inRate.zats;
    const r = w - (w % 10n ** 16n);
    setAmount(r > 0n ? formatAmount(r, BNB_DECIMALS, 2) : "0");
  };
  const zecHave = zecBalance === null ? null : parseAmount(trimZec(zecBalance), ZEC_DECIMALS);
  const zecShort =
    dir === "in" &&
    !byLink &&
    z.isConnected &&
    zecHave !== null &&
    quote !== null &&
    BigInt(quote.zec) > zecHave;

  const go = (f: () => Promise<{ id: string } | null>) => {
    setBusy(true);
    setErr(null);
    f()
      .then((t) => t && watch(t.id))
      .catch((e: unknown) => setErr(firstLine(e)))
      .finally(() => setBusy(false));
  };

  const openDeposit = s.transfers.find(
    (t) => (t.direction === "out" && t.step === "depositing") || draftMayHaveDeposited(t),
  );

  // One button walks the user through whatever is missing, like any bridge.
  let action: { label: string; run?: (() => void) | undefined } = {
    label: dir === "out" ? "Keep in Zcash" : "Bring back to BNB Chain",
  };
  if (!canBridge(network)) action = { label: "Mainnet only" };
  else if (zcashWrongNetwork) action = { label: `Switch NoirWallet to ${network.network}` };
  else if (dir === "in" && !byLink && !z.isConnected && !refund.address)
    action = refund.bad
      ? { label: "Refund needs a u1… address with Orchard" }
      : {
          label: "Connect NoirWallet or paste a refund address",
          run: () => void connectZcash().catch((e: unknown) => setErr(firstLine(e))),
        };
  else if (dir === "in" && !pocketOn && delivery.bad)
    action = { label: "Check the delivery address" };
  else if (!isConnected) action = { label: "Connect BNB wallet", run: openConnectModal };
  else if (chainId !== network.bsc.id)
    action = {
      label: switching ? "Switching…" : "Switch to BNB Chain",
      run: () => switchChain({ chainId: network.bsc.id }),
    };
  else if (!s.vault)
    action = {
      label: s.unlocking
        ? s.confirming
          ? "Sign once more to confirm…"
          : "Sign in your wallet…"
        : "Unlock",
      run: () => void s.unlock(),
    };
  else if (pocketOn) {
    if (!pocketZat) action = { label: "Enter an amount" };
    else if (pocketZat < POCKET_MIN_ZAT)
      action = { label: `At least ${formatAmount(POCKET_MIN_ZAT, ZEC_DECIMALS)} ZEC` };
    else if (z.isConnected && zecHave !== null && pocketZat > zecHave)
      action = { label: "Not enough shielded ZEC" };
    else if (busy) action = { label: "Locking quote…" };
    else
      action = {
        label: "Fill Pocket",
        run: () =>
          go(async () => {
            if (!s.vault || !pocketZat) throw new Error("Not ready");
            try {
              const t = await startPocket(
                { vault: s.vault },
                {
                  amountZec: pocketZat,
                  zcash: z.isConnected
                    ? z
                    : { shieldedAddress: refund.address, transparentAddress: null },
                },
              );
              s.upsert(t);
              return t;
            } catch (e) {
              // Emptying a Pocket sends what is left back to this address: shielded only.
              if (e instanceof TransparentRefundNeeded) {
                throw new Error("A Pocket needs a shielded Zcash address.");
              }
              throw e;
            }
          }),
      };
  } else if (dir === "in" && zecText && !amount && !inRate) action = { label: "Getting a rate…" };
  else if (wei === null) action = { label: amount ? "Enter a valid amount" : "Enter an amount" };
  else if (!amountOk) {
    const minZec = dir === "in" ? zecForWei(min) : null;
    action = {
      label:
        minZec !== null
          ? `Minimum ≈ ${formatAmount(minZec, ZEC_DECIMALS, 4)} ZEC (${formatAmount(min, BNB_DECIMALS)} BNB)`
          : `Minimum ${formatAmount(min, BNB_DECIMALS)} ${inUnit}`,
    };
  } else if (insufficient) action = { label: `Not enough ${inUnit}` };
  else if (zecShort) action = { label: "Not enough shielded ZEC" };
  else if (noGas) action = { label: "Not enough BNB for gas" };
  else if (dir === "out" && distinctive)
    action = { label: usdtIn ? "Use a whole-dollar amount" : "Use a round amount (0.01 steps)" };
  else if (dir === "out" && !payout.address)
    action = { label: payout.bad ? "Shielded address only" : "Enter a Zcash address" };
  else if (dir === "out" && splitErr) action = { label: splitErr };
  else if (dir === "out" && !s.pool && network.privacyPools)
    action = s.unlocking
      ? { label: "Sign in your wallet…" }
      : { label: "Open pool account", run: () => void s.unlock() };
  else if (busy)
    action = {
      label: dir === "out" ? (proving ? "Proving…" : "Confirm in wallet…") : "Locking quote…",
    };
  else if (dir === "out" && openDeposit)
    // A deposit the wallet may already have sent: settle it before offering another, so a
    // retry can't deposit twice.
    action = {
      label: "Finish your open deposit",
      run: () => watch(openDeposit.id, "out"),
    };
  else if (dir === "out" && (current?.zec === undefined || current.swapIn === undefined))
    // The estimate sets the rate floor: no bridge out until there is one.
    action = { label: current?.err ? "No rate right now" : "Getting a rate…" };
  else if (dir === "out" && !quoteFresh) action = { label: "Refreshing the rate…" };
  else if (dir === "out")
    action = {
      label: "Keep in Zcash",
      run: () =>
        go(async () => {
          if (!s.vault || !s.pool || !s.owner || !sendTx || wei === null || !payout.address)
            throw new Error("Not ready");
          const t = await startBridgeOut(
            { vault: s.vault, pool: s.pool, owner: s.owner },
            {
              amountWei: wei,
              zcashRecipient: payout.address,
              hold,
              fast,
              ...(usdtIn ? { payToken: "USDT" as const } : {}),
              ...(splitOn
                ? {
                    split: {
                      parts: splitParts,
                      recipients: [payout.address, ...(splitTo.addresses ?? [])],
                    },
                  }
                : {}),
              // The rate the user saw sets the least ZEC the swap may give days later.
              ...(current?.zec !== undefined && current.swapIn !== undefined
                ? { estimate: { zecOut: current.zec, swapIn: current.swapIn } }
                : {}),
            },
            sendTx,
          );
          s.upsert(t);
          return t;
        }),
    };
  else if (byLink)
    action = {
      label: "Make pay link",
      run: () =>
        go(async () => {
          if (!s.vault || wei === null) throw new Error("Not ready");
          const t = await createPayLink(
            { vault: s.vault },
            {
              depositWei: wei,
              ...(delivery.address
                ? {
                    deliverTo: delivery.address,
                    fast,
                    ...(asUsdt ? { deliverToken: "USDT" as const } : {}),
                  }
                : {}),
            },
          );
          s.upsert(t);
          return t;
        }),
    };
  else
    action = {
      label: "Bring back to BNB Chain",
      run: () =>
        go(async () => {
          if (!s.vault || wei === null) throw new Error("Not ready");
          const ctx = { vault: s.vault };
          try {
            const t = await startBridgeIn(ctx, {
              depositWei: wei,
              zcash: z.isConnected
                ? z
                : { shieldedAddress: refund.address, transparentAddress: null },
              hold,
              ...(delivery.address
                ? {
                    deliverTo: delivery.address,
                    fast,
                    ...(asUsdt ? { deliverToken: "USDT" as const } : {}),
                  }
                : {}),
            });
            s.upsert(t);
            return t;
          } catch (e) {
            // A refund to the public t-address links the user's Zcash activity; ask first.
            if (!(e instanceof TransparentRefundNeeded)) throw e;
            setRefundAsk(e.message);
            return null;
          }
        }),
    };

  const bnbPanel = (side: "From" | "To") => (
    <Panel
      side={side}
      title={side === "From" ? "From your public wallet" : "Lands as"}
      icon={<BnbIcon />}
      chain="BNB Chain"
      tag={side === "To" ? "private pool" : undefined}
      tagTone={side === "To" ? "shield" : "public"}
      aside={
        side === "From" && (usdtIn ? usdtBal.data !== undefined : balance.data) ? (
          <button
            type="button"
            className="hover:text-fg"
            onClick={() =>
              setAmount(formatAmount(maxOut - (maxOut % roundGrid), BNB_DECIMALS, usdtIn ? 0 : 2))
            }
          >
            Balance{" "}
            {formatAmount(
              usdtIn ? (usdtBal.data ?? 0n) : (balance.data?.value ?? 0n),
              BNB_DECIMALS,
              usdtIn ? 2 : 4,
            )}{" "}
            · Max<span className="sr-only">, use the most you can send</span>
          </button>
        ) : undefined
      }
    >
      <input
        aria-label={`${side === "From" ? inUnit : "BNB"} amount`}
        inputMode="decimal"
        value={amount}
        placeholder="0.0"
        onChange={(e) => {
          setAmount(cleanAmountInput(e.target.value));
          setZecText(null);
          setErr(null);
        }}
        className="w-full min-w-0 bg-transparent font-display text-4xl tracking-tight outline-none placeholder:text-faint"
      />
      {side === "From" && usdtOffered ? (
        <div role="group" aria-label="Pay with" className="flex shrink-0 gap-1">
          {(["BNB", "USDT"] as const).map((tk) => (
            <button
              key={tk}
              type="button"
              aria-pressed={(tk === "USDT") === payUsdt}
              onClick={() => {
                if ((tk === "USDT") === payUsdt) return;
                setPayUsdt(tk === "USDT");
                // An amount in the other unit means nothing here; keep only an empty field's default.
                setAmount((a) =>
                  a === "" || a === "25" || a === "0.02" ? (tk === "USDT" ? "25" : "0.02") : "",
                );
                setErr(null);
              }}
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[0.7rem] tracking-wider transition-colors ${(tk === "USDT") === payUsdt ? "border-line-strong text-fg" : "border-transparent text-faint hover:text-dim"}`}
            >
              {tk}
            </button>
          ))}
        </div>
      ) : (
        <Unit>BNB</Unit>
      )}
    </Panel>
  );
  const zecPanel = (side: "From" | "To") => (
    <Panel
      side={side}
      title={side === "From" ? "From your shielded Zcash" : "Lands in your shielded Zcash"}
      icon={<ZecIcon />}
      chain="Zcash"
      tag={side === "To" ? "shielded · unlinked" : "shielded"}
      aside={
        side === "From" && zecBalance !== null ? (
          <button
            type="button"
            className="hover:text-fg"
            onClick={() => {
              // Leave room for the Zcash network fee of the payment itself.
              const have = zecHave ?? 0n;
              typeZec(
                formatAmount(have > ZEC_FEE_ROOM ? have - ZEC_FEE_ROOM : 0n, ZEC_DECIMALS, 8),
              );
            }}
          >
            Shielded {zecBalance} · Max<span className="sr-only">, use the most you can send</span>
          </button>
        ) : side === "To" && quote ? (
          quoteFresh ? (
            "Live rate"
          ) : (
            "Updating rate…"
          )
        ) : undefined
      }
    >
      {side === "From" ? (
        <input
          aria-label="ZEC amount"
          inputMode="decimal"
          placeholder="0.0"
          value={
            zecText ?? (quote && !pocketOn ? formatAmount(BigInt(quote.zec), ZEC_DECIMALS, 5) : "")
          }
          onChange={(e) => typeZec(e.target.value)}
          // Once typed, show what the bridge will really take: the quote for the BNB amount.
          // A Pocket keeps exactly the ZEC typed, so it stays as typed.
          onBlur={() => quote && !pocketOn && setZecText(null)}
          className="w-full min-w-0 bg-transparent font-display text-4xl tracking-tight outline-none placeholder:text-faint"
        />
      ) : (
        <span
          className={`w-full truncate font-display text-4xl tracking-tight ${quote ? "" : "text-faint"}`}
        >
          {quote ? fmtZec(quote.zec, 5).replace(" ZEC", "") : "0.0"}
        </span>
      )}
      <Unit>ZEC</Unit>
    </Panel>
  );

  const heading =
    stage === "check"
      ? dir === "out"
        ? "Check, then keep it"
        : byLink
          ? "Check, then make the link"
          : "Check, then bring it back"
      : dir === "out"
        ? "How much do you want to keep?"
        : byLink
          ? "How much should they pay you?"
          : pocketOn
            ? "How much goes in your Pocket?"
            : "How much do you want back?";
  const amountReady =
    dir === "in" && pocketOn ? !!pocketZat && pocketZat >= POCKET_MIN_ZAT : amountOk;
  const summary =
    dir === "in" && pocketOn
      ? pocketZat
        ? fmtZec(pocketZat, 5)
        : "—"
      : `${amount || "0"} ${dir === "out" ? inUnit : "BNB"}`;

  const watching = s.transfers.find((t) => t.id === params.get("t"));
  const side = <ActivityPanel current={watching?.id} onPick={(t) => watch(t.id, t.direction)} />;
  if (watching) {
    return (
      <Layout side={side}>
        <Progress t={watching} detail={s.live[watching.id]?.detail} onNew={flipTo(dir)} />
      </Layout>
    );
  }

  return (
    <Layout side={side}>
      <div className="relative">
        {/* The slab sits behind the card's top right, pinned from the top as the card grows. */}
        <div
          aria-hidden
          className="slab lp-slab-in pointer-events-none absolute -top-8 -right-6 -z-10 hidden h-[26rem] w-[78%] sm:block md:-right-16 lg:-right-8"
        />
        <KeptBalance dir={dir} />
        {/* As metamask.io's hero card does, the form rises in once as the page opens. */}
        <div className="glass lp-card-in rounded-[1.75rem] p-2.5 shadow-[0_30px_80px_-40px_rgb(61_6_95/0.55)]">
          <Steps
            at={stage}
            last={dir === "out" ? "Keep" : "Bring back"}
            onAmount={() => setStage("amount")}
          />
          <h1 className="px-3 pt-1 pb-4 font-display text-[2.15rem] leading-[1.05] font-extrabold tracking-tight">
            <span className="mm-line mm-line-in">
              <span key={`${dir}-${stage}`}>{heading}</span>
            </span>
          </h1>
          {stage === "amount" ? (
            <>
              {dir === "in" && (
                <div
                  className="flex flex-wrap gap-1.5 px-3 pb-3"
                  role="group"
                  aria-label="Who pays"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setByLink(false);
                      setPocket(false);
                    }}
                    aria-pressed={!byLink && !pocketOn}
                    className={`rounded-full px-3.5 py-1.5 text-[0.8rem] font-medium transition-colors ${!byLink && !pocketOn ? "bg-ink text-on-ink" : "bg-fg/5 text-dim hover:bg-fg/10 hover:text-fg"}`}
                  >
                    From my NoirWallet
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setByLink(true);
                      setPocket(false);
                    }}
                    aria-pressed={byLink}
                    className={`rounded-full px-3.5 py-1.5 text-[0.8rem] font-medium transition-colors ${byLink ? "bg-ink text-on-ink" : "bg-fg/5 text-dim hover:bg-fg/10 hover:text-fg"}`}
                  >
                    Invoice someone
                  </button>
                  {groupPayAvailable && (
                    <button
                      type="button"
                      onClick={() => {
                        setPocket(true);
                        setByLink(false);
                      }}
                      aria-pressed={pocketOn}
                      className={`rounded-full px-3.5 py-1.5 text-[0.8rem] font-medium transition-colors ${pocketOn ? "bg-ink text-on-ink" : "bg-fg/5 text-dim hover:bg-fg/10 hover:text-fg"}`}
                    >
                      Pocket
                    </button>
                  )}
                </div>
              )}
              {dir === "out" ? (
                bnbPanel("From")
              ) : pocketOn ? (
                zecPanel("From")
              ) : (
                <div className="grid gap-2">
                  {zecPanel("From")}
                  {bnbPanel("To")}
                </div>
              )}
              {/* Shown before the pool numbers load, so the card doesn't move when they arrive. */}
              {dir === "out" && !usdtIn && network.privacyPools && (
                <div className="px-3 pb-3">
                  <AmountPresets
                    sizes={bnbSizes}
                    wei={wei}
                    onPick={(a) => {
                      setAmount(a);
                      setZecText(null);
                      setErr(null);
                    }}
                  />
                </div>
              )}

              {dir === "out" && !usdtIn && !fast && !splitOn && amountOk && !distinctive && (
                <RareAmount
                  sizes={bnbSizes}
                  wei={wei}
                  onPick={(a) => {
                    setAmount(a);
                    setZecText(null);
                    setErr(null);
                  }}
                />
              )}
              {dir === "out" && (
                <dl className="px-3 pt-2 pb-1 text-sm">
                  <Line
                    k="Lands as"
                    v={
                      quote ? (
                        <span data-testid="lands-as">
                          ≈ {fmtZec(quote.zec, 5)}{" "}
                          <span className="text-faint">
                            · {quoteFresh ? "Live rate" : "Updating rate…"}
                          </span>
                        </span>
                      ) : (
                        "—"
                      )
                    }
                  />
                </dl>
              )}
              <button
                type="button"
                className="btn btn-primary mt-3 w-full rounded-2xl py-4 text-[1rem]"
                disabled={!amountReady}
                onClick={() => setStage("check")}
              >
                <Roll>Check</Roll>
              </button>
            </>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-3 rounded-2xl border border-line bg-base/70 px-4 py-3.5">
                <span className="font-display text-3xl font-extrabold tracking-tight">
                  {summary}
                </span>
                <button
                  type="button"
                  onClick={() => setStage("amount")}
                  className="text-sm text-dim underline-offset-4 hover:text-fg hover:underline"
                >
                  Change
                </button>
              </div>
              {dir === "out" && <div className="mt-2">{zecPanel("To")}</div>}
              <PrivacyPath
                stops={
                  dir === "out"
                    ? [
                        { at: "Pool", note: "deposit today" },
                        {
                          at: "Crowd",
                          note: fast
                            ? "pool check only"
                            : sized
                              ? `${String(same ?? sized.crowd)} ${same !== null ? "the same size" : "like it"}`
                              : "others like it",
                        },
                        {
                          at: "Zcash",
                          note: fast
                            ? "after the check"
                            : (() => {
                                const w =
                                  sized?.wait ??
                                  (usdtIn ? poolNumbers?.ppUsdt : poolNumbers?.bnb)?.gateWait;
                                return w ? `in about ${duration(w)}` : "when the wait ends";
                              })(),
                        },
                      ]
                    : [
                        { at: "NoirWallet", note: "one approval" },
                        {
                          at: hold && !pocketOn && !byLink ? "Hold" : "Swap",
                          note:
                            hold && !pocketOn && !byLink
                              ? `${String(HOLD_DEFAULTS.minHoldMs / 3_600_000)}–${String(HOLD_DEFAULTS.maxHoldMs / 3_600_000)} h on NEAR`
                              : quote?.seconds
                                ? `about ${duration(quote.seconds)}`
                                : "NEAR Intents",
                        },
                        pocketOn
                          ? { at: "Pocket", note: "NEAR private shard" }
                          : delivery.address
                            ? { at: asUsdt ? "USDT" : "BNB", note: "at your address" }
                            : { at: "Pool", note: "private balance" },
                      ]
                }
              />

              {dir === "out" && (
                <div className="mt-2 grid gap-1 rounded-2xl border border-line bg-fg/[0.02] px-4 py-3 focus-within:border-line-strong">
                  <label htmlFor="keep-recipient" className="text-[0.7rem] text-faint">
                    {splitOn ? "Zcash recipients" : "Zcash recipient"}
                    {recipient === null && z.shieldedAddress ? " · your NoirWallet" : ""}
                  </label>
                  <input
                    id="keep-recipient"
                    spellCheck={false}
                    autoComplete="off"
                    value={to}
                    onChange={(e) => setRecipient(e.target.value.trim())}
                    placeholder="u1… shielded address"
                    className={`w-full bg-transparent font-mono text-sm outline-none placeholder:text-faint ${payout.bad ? "text-bad" : ""}`}
                  />
                  {splitOn &&
                    moreTo.map((a, i) => (
                      <span key={i} className="flex items-center gap-2 border-t border-line pt-2">
                        <input
                          spellCheck={false}
                          autoComplete="off"
                          aria-label={`Zcash recipient ${String(i + 2)}`}
                          value={a}
                          onChange={(e) =>
                            setMoreTo((m) => m.map((x, j) => (j === i ? e.target.value.trim() : x)))
                          }
                          placeholder="u1… shielded address"
                          className="min-w-0 flex-1 bg-transparent font-mono text-sm outline-none placeholder:text-faint"
                        />
                        <button
                          type="button"
                          aria-label={`Remove recipient ${String(i + 2)}`}
                          className="text-faint hover:text-fg"
                          onClick={(e) => {
                            e.preventDefault();
                            setMoreTo((m) => m.filter((_, j) => j !== i));
                          }}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  {splitOn && moreTo.length + 1 < Math.min(MAX_SPLIT_RECIPIENTS, splitParts) && (
                    <button
                      type="button"
                      className="justify-self-start text-xs text-dim hover:text-fg"
                      onClick={(e) => {
                        e.preventDefault();
                        setMoreTo((m) => [...m, ""]);
                      }}
                    >
                      + Add address
                    </button>
                  )}
                </div>
              )}

              {dir === "in" && (
                <div className="mt-2 space-y-2">
                  {!pocketOn && (
                    <div className="flex items-end gap-2 rounded-2xl border border-line bg-fg/[0.02] px-4 py-3 focus-within:border-line-strong">
                      <label className="grid min-w-0 flex-1 gap-1">
                        <span className="text-[0.7rem] text-faint">Deliver to (optional)</span>
                        <input
                          spellCheck={false}
                          autoComplete="off"
                          value={deliverTo}
                          onChange={(e) => setDeliverTo(e.target.value.trim())}
                          placeholder="0x… BNB Chain address"
                          className={`min-w-0 bg-transparent font-mono text-sm outline-none placeholder:text-faint ${delivery.bad ? "text-bad" : ""}`}
                        />
                      </label>
                      {network.privacyPools?.usdt && (
                        <div role="group" aria-label="Deliver as" className="flex shrink-0 gap-1">
                          {(["BNB", "USDT"] as const).map((tk) => (
                            <button
                              key={tk}
                              type="button"
                              aria-pressed={(tk === "USDT") === asUsdt}
                              onClick={() => setAsUsdt(tk === "USDT")}
                              className={`rounded-full border px-2.5 py-0.5 font-mono text-[0.65rem] tracking-wider transition-colors ${(tk === "USDT") === asUsdt ? "border-line-strong text-fg" : "border-transparent text-faint hover:text-dim"}`}
                            >
                              {tk}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {!z.isConnected && !byLink && (
                    <label className="grid gap-1 rounded-2xl border border-line bg-fg/[0.02] px-4 py-3 focus-within:border-line-strong">
                      <span className="text-[0.7rem] text-faint">
                        Refund address, from any Zcash wallet
                      </span>
                      <input
                        spellCheck={false}
                        autoComplete="off"
                        value={refundTo}
                        onChange={(e) => setRefundTo(e.target.value.trim())}
                        placeholder="u1… shielded address"
                        className={`w-full bg-transparent font-mono text-sm outline-none placeholder:text-faint ${refund.bad ? "text-bad" : ""}`}
                      />
                    </label>
                  )}
                  {delivery.reason && (
                    <p className={`px-3 text-xs ${delivery.bad ? "text-bad" : "text-ember-light"}`}>
                      {delivery.reason}
                    </p>
                  )}
                </div>
              )}

              {((dir === "out" && !usdtIn) || (holdAvailable && !byLink && !pocketOn)) && (
                <div className="flex flex-wrap gap-1.5 px-3 pt-4" role="group" aria-label="Choices">
                  {dir === "out" && !usdtIn && (
                    <button
                      type="button"
                      onClick={() => setSplit((x) => !x)}
                      aria-pressed={split}
                      className={`rounded-full px-3.5 py-1.5 text-[0.8rem] font-medium transition-colors ${split ? "bg-ink text-on-ink" : "bg-fg/5 text-dim hover:bg-fg/10 hover:text-fg"}`}
                    >
                      Split into parts
                    </button>
                  )}
                  {holdAvailable && !byLink && !pocketOn && (
                    <button
                      type="button"
                      onClick={() => setHold((h) => !h)}
                      aria-pressed={hold}
                      className={`rounded-full px-3.5 py-1.5 text-[0.8rem] font-medium transition-colors ${hold ? "bg-ink text-on-ink" : "bg-fg/5 text-dim hover:bg-fg/10 hover:text-fg"}`}
                    >
                      Hold {HOLD_DEFAULTS.minHoldMs / 3_600_000}–
                      {HOLD_DEFAULTS.maxHoldMs / 3_600_000} h first
                    </button>
                  )}
                </div>
              )}
              <dl className="space-y-2 px-3 pt-4 pb-1 text-sm">
                {dir === "out" ? (
                  <>
                    <Line
                      k="Relayer fee"
                      v={
                        usdtIn
                          ? `~${(Number(USDT_ROUND_TRIP_BPS) / 100).toFixed(1)}% in ppUSDT`
                          : feeBps === null
                            ? "—"
                            : `${(feeBps / 100).toFixed(2)}%`
                      }
                    />
                    {usdtIn && <Line k="Pool" v="ppUSDT · earns Aave yield while it waits" />}
                    <Line k="Privacy" v={<PrivacyChoice fast={fast} onChange={setFast} />} />
                    {splitOn && (
                      <Line
                        k="Parts"
                        v={
                          splitMost < 2 ? (
                            <span className="text-ember-light">Too small to split</span>
                          ) : (
                            <span role="group" aria-label="Parts" className="flex gap-1">
                              {Array.from({ length: MAX_SPLIT_PARTS - 1 }, (_, i) => i + 2).map(
                                (n) => (
                                  <button
                                    key={n}
                                    type="button"
                                    disabled={n > splitMost}
                                    aria-pressed={n === splitParts}
                                    onClick={() => setParts(n)}
                                    className={`rounded-full border px-2 py-0.5 font-mono text-[0.7rem] transition-colors disabled:opacity-30 ${n === splitParts ? "border-line-strong text-fg" : "border-transparent text-faint hover:text-dim"}`}
                                  >
                                    {n}
                                  </button>
                                ),
                              )}
                            </span>
                          )
                        }
                      />
                    )}
                    <Line
                      k="Pays out after"
                      v={
                        fast ? (
                          <span className="text-ember-light">pool check · smaller crowd</span>
                        ) : (
                          `${String(ANONYMITY_GATE_DEFAULTS.minLaterDeposits)} more deposits, ${String(ANONYMITY_GATE_DEFAULTS.minAgeSeconds / 3600)} h, then ${between(RELEASE_DELAY.minSeconds, RELEASE_DELAY.maxSeconds)} more`
                        )
                      }
                    />
                    <Line
                      k="Ready in"
                      v={readyIn(
                        fast,
                        sized?.wait ?? (usdtIn ? poolNumbers?.ppUsdt : poolNumbers?.bnb)?.gateWait,
                      )}
                    />
                    {/* Held in place before the pool numbers load, so the card doesn't grow. */}
                    {!fast && (
                      <Line
                        k="Hidden among"
                        v={
                          !sized ? (
                            "—"
                          ) : sized.crowd < 10 ? (
                            <span className="text-ember-light">
                              {sized.crowd} deposits this size or more · try less
                            </span>
                          ) : same !== null ? (
                            `${String(same)} others this size · ${String(sized.crowd)} this size or larger`
                          ) : (
                            `${String(sized.crowd)} deposits this size or more`
                          )
                        }
                      />
                    )}
                    <Line k="Swap" v={quote?.seconds ? `~${duration(quote.seconds)}` : "—"} />
                  </>
                ) : pocketOn ? (
                  <>
                    <Line
                      k="You pay"
                      v={
                        pocketZat ? (
                          z.isConnected && zecHave !== null && pocketZat > zecHave ? (
                            <span className="text-ember-light">
                              {fmtZec(pocketZat, 5)} · more than you hold
                            </span>
                          ) : (
                            fmtZec(pocketZat, 5)
                          )
                        ) : (
                          "—"
                        )
                      }
                    />
                    <Line k="Lands as" v="Pocket on NEAR's private shard" />
                    <Line k="Spend" v="when you choose" />
                  </>
                ) : (
                  <>
                    <Line
                      k={byLink ? "They pay" : "You pay"}
                      v={
                        wei !== null && !amountOk && zecForWei(min) !== null ? (
                          <span className="text-ember-light">
                            Minimum ≈ {formatAmount(zecForWei(min) ?? 0n, ZEC_DECIMALS, 4)} ZEC
                          </span>
                        ) : zecShort ? (
                          <span className="text-ember-light">
                            {quote ? fmtZec(quote.zec, 5) : "—"} · more than you hold
                          </span>
                        ) : quote ? (
                          fmtZec(quote.zec, 5)
                        ) : (
                          "—"
                        )
                      }
                    />
                    <Line
                      k="Lands as"
                      v={
                        delivery.address ? (
                          `${asUsdt ? "USDT" : "BNB"} at your address · ${fast ? "after the pool check" : "after the wait"}`
                        ) : asUsdt ? (
                          <span className="text-ember-light">private balance · add Deliver to</span>
                        ) : (
                          "private balance"
                        )
                      }
                    />
                    {delivery.address && (
                      <>
                        <Line k="Privacy" v={<PrivacyChoice fast={fast} onChange={setFast} />} />
                        <Line
                          k="Ready in"
                          v={readyIn(fast, sized?.wait ?? poolNumbers?.bnb.gateWait)}
                        />
                      </>
                    )}
                    <Line k="Swap" v={quote?.seconds ? `~${duration(quote.seconds)}` : "—"} />
                  </>
                )}
              </dl>
              <button
                type="button"
                className="btn btn-primary mt-3 w-full rounded-2xl py-4 text-[1rem]"
                disabled={!action.run || busy}
                onClick={action.run}
              >
                <Roll>{action.label}</Roll>
              </button>
              {/* A disabled button can't be focused, so say what it waits for, or what is running. */}
              <p className="sr-only" aria-live="polite">
                {!action.run || busy ? action.label : ""}
              </p>

              {refundAsk && (
                <div
                  ref={refundDialog}
                  role="alertdialog"
                  aria-labelledby="refund-ask-title"
                  aria-describedby="refund-ask-text"
                  tabIndex={-1}
                  className="mt-3 rounded-2xl border border-line p-4 text-sm"
                >
                  <p id="refund-ask-title" className="font-medium">
                    Refund to your public t-address?
                  </p>
                  <p id="refund-ask-text" className="mt-1 text-dim">
                    {refundAsk}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      className="btn btn-ghost flex-1"
                      disabled={busy}
                      onClick={() => setRefundAsk(null)}
                    >
                      <Roll>Cancel</Roll>
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary flex-1"
                      disabled={busy || !s.vault || wei === null}
                      onClick={() => {
                        setRefundAsk(null);
                        go(async () => {
                          if (!s.vault || wei === null) throw new Error("Not ready");
                          const t = await startBridgeIn(
                            { vault: s.vault },
                            {
                              depositWei: wei,
                              zcash: z,
                              hold,
                              allowTransparentRefund: true,
                              ...(delivery.address
                                ? {
                                    deliverTo: delivery.address,
                                    fast,
                                    ...(asUsdt ? { deliverToken: "USDT" as const } : {}),
                                  }
                                : {}),
                            },
                          );
                          s.upsert(t);
                          return t;
                        });
                      }}
                    >
                      <Roll>Refund to t-address</Roll>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          {(err ?? s.error ?? quoteErr) && <InlineError raw={err ?? s.error ?? quoteErr ?? ""} />}
        </div>
      </div>
    </Layout>
  );
}

/** The extra split recipients as shielded payout addresses; blank fields are left out. */
function parseSplitTo(moreTo: readonly string[]): { addresses: string[] | null; bad: boolean } {
  const out: string[] = [];
  for (const a of moreTo) {
    if (a.trim() === "") continue;
    try {
      out.push(shieldedPayoutAddress(a, network.network));
    } catch {
      return { addresses: null, bad: true };
    }
  }
  return { addresses: out, bad: false };
}

/** The bridge card stays centred; activity sits in the free space beside it (below on phones). */
function Layout({ children, side }: { children: ReactNode; side: ReactNode }) {
  return (
    <div className="mm-own mx-auto grid max-w-[36rem] gap-8 pt-2 sm:pt-6 lg:max-w-none lg:grid-cols-[minmax(0,40rem)_minmax(0,1fr)] lg:items-start lg:gap-12 xl:grid-cols-[minmax(0,44rem)_minmax(0,1fr)] xl:gap-16">
      <div>{children}</div>
      <aside className="lp-in lg:sticky lg:top-24" style={{ ["--i" as string]: 5 }}>
        {side}
      </aside>
    </div>
  );
}

/** Every transfer in this browser with its stage; picking one shows its steps in the card. */
function ActivityPanel({
  current,
  onPick,
}: {
  current: string | undefined;
  onPick: (t: Transfer) => void;
}) {
  const s = useSession();
  const { isConnected } = useAccount();
  const stored = useLockedTransferCount();
  const { openConnectModal } = useConnectModal();
  // Those waiting for the user first, then the moving ones, then the latest finished.
  const shown = listed(s.transfers);
  const att = (t: Transfer) => groupAttention(t, s.transfers);
  const list = [
    ...shown.filter((t) => att(t) === "action"),
    ...shown.filter((t) => att(t) === "moving"),
    ...shown.filter((t) => att(t) === "done").slice(0, 4),
  ];
  return (
    <section className="glass rounded-[1.5rem] p-2.5">
      <div className="flex items-center justify-between px-3 pt-2 pb-3">
        <h2 className="font-display tracking-tight">Activity</h2>
        {s.transfers.length > 0 && (
          <Link prefetch={false} href="/app/activity" className="text-xs text-dim hover:text-fg">
            All →
          </Link>
        )}
      </div>
      {list.length === 0 ? (
        <p className="px-3 pb-3 text-sm text-faint">
          {s.vault ? (
            "No transfers yet."
          ) : (
            <button
              type="button"
              onClick={() => (isConnected ? void s.unlock() : openConnectModal?.())}
              disabled={s.unlocking}
              className="text-left text-ember-light underline-offset-4 hover:underline disabled:opacity-60"
            >
              {s.unlocking
                ? "Sign in your wallet…"
                : isConnected
                  ? stored
                    ? `${transfersOnDevice(stored)} · Unlock →`
                    : "Unlock to see your transfers →"
                  : "Connect a wallet to see your transfers →"}
            </button>
          )}
        </p>
      ) : (
        <ul className="space-y-1.5">
          {list.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => onPick(t)}
                aria-current={t.id === current ? "true" : undefined}
                className={`w-full space-y-2.5 rounded-2xl border px-3.5 py-3 text-left transition-colors ${t.id === current ? "border-line-strong bg-fg/[0.05]" : "border-transparent hover:bg-fg/[0.03]"}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm">
                    {t.facts.splitIndex
                      ? `Part ${String(t.facts.splitIndex)} of ${String(t.facts.splitCount ?? t.facts.splitIndex)} → ZEC`
                      : t.direction === "out"
                        ? `${fmtOutIn(t.facts)} → ZEC${t.facts.splitParts ? ` · ${String(t.facts.splitParts)} parts` : ""}`
                        : inTitle(t.facts)}
                  </span>
                  <StepBadge t={t} />
                </span>
                <StageBar t={t} />
                <span className="block truncate text-xs text-faint">
                  {s.live[t.id]?.detail ?? ago(t.createdAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Each public step so far with its explorer link, so the proof is in sight while it runs. */
function ProofLinks({ t }: { t: Transfer }) {
  const rows = evidenceRows(t);
  if (rows.length === 0) return null;
  return (
    // Closed by default, so the deposit and the payout aren't side by side on screen.
    <details className="group mt-2 rounded-2xl border border-line px-4 py-3">
      <summary className="eyebrow flex cursor-pointer list-none items-center justify-between">
        On-chain proof
        <span className="text-faint group-open:hidden">Show</span>
        <span className="hidden text-faint group-open:inline">Hide</span>
      </summary>
      <p className="mt-1.5 text-xs text-ember-light">These link your deposit to your payout.</p>
      <ul className="mt-1.5 space-y-1 text-sm">
        {rows.map((r) => (
          <li key={r.step} className="flex justify-between gap-4">
            <span className="text-faint">
              {r.step} <span className="text-faint">· {r.chain}</span>
            </span>
            {r.url ? (
              <a
                href={r.url}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-dim underline-offset-4 hover:text-fg hover:underline"
              >
                {short(r.ref)} ↗
              </a>
            ) : (
              <span className="font-mono text-dim">{short(r.ref)}</span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** A started transfer's steps, in the same card as the form, until the user starts another. */
function Progress({
  t,
  detail,
  onNew,
}: {
  t: Transfer;
  detail: string | undefined;
  onNew: () => void;
}) {
  const out = t.direction === "out";
  const notify = useNotifyState();
  return (
    <>
      <div className="relative">
        <div
          aria-hidden
          className="slab lp-slab-in pointer-events-none absolute -top-8 -right-6 -z-10 hidden h-[26rem] w-[78%] sm:block md:-right-16 lg:-right-8"
        />
        <div className="glass lp-card-in rounded-[1.75rem] p-2.5 shadow-[0_30px_80px_-40px_rgb(61_6_95/0.55)]">
          <div className="flex items-center justify-between gap-3 px-3 pt-2 pb-3">
            <h1 className="font-display text-3xl font-extrabold">
              {out ? `${fmtOutIn(t.facts)} → ZEC` : inTitle(t.facts)}
            </h1>
            <StepBadge t={t} />
          </div>
          <MoneyStages t={t} />
          <div className="rounded-2xl border border-line bg-fg/[0.02] p-5">
            <Timeline t={t} detail={detail} />
            <TransferActions t={t} />
          </div>
          <ProofLinks t={t} />
          <div className="flex items-center justify-between px-3 pt-4 pb-2 text-sm">
            <Link
              prefetch={false}
              href={`/app/transfer?id=${t.id}`}
              className="text-dim hover:text-fg"
            >
              Details →
            </Link>
            <button type="button" onClick={onNew} className="text-dim hover:text-fg">
              New transfer
            </button>
          </div>
        </div>
      </div>
      {!isTerminal(t) && (
        <div className="mt-5 space-y-3 text-center">
          <p className="text-xs text-faint">
            {watchable(t) && notify.on
              ? "Runs while Underpass is open. You'll be notified."
              : "Runs while Underpass is open."}
          </p>
          {watchable(t) && <NotifyToggle variant="inline" />}
        </div>
      )}
    </>
  );
}

/** Where you are in the three steps. Amount can be reopened from Check. */
function Steps({
  at,
  last,
  onAmount,
}: {
  at: "amount" | "check";
  last: string;
  onAmount: () => void;
}) {
  const item = (label: string, on: boolean, done: boolean, onClick?: () => void) => (
    <li className="flex items-center gap-2">
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="text-dim underline-offset-4 hover:text-fg hover:underline"
        >
          {label}
        </button>
      ) : (
        <span
          aria-current={on ? "step" : undefined}
          className={on ? "font-medium text-fg" : done ? "text-dim" : "text-faint"}
        >
          {label}
        </span>
      )}
    </li>
  );
  return (
    <ol className="flex items-center gap-2 px-3 pt-2 pb-3 text-[0.8rem]" aria-label="Steps">
      {item("Amount", at === "amount", at === "check", at === "check" ? onAmount : undefined)}
      <li aria-hidden className="h-px w-5 bg-line-strong" />
      {item("Check", at === "check", false)}
      <li aria-hidden className="h-px w-5 bg-line-strong" />
      {item(last, false, false)}
    </ol>
  );
}

function Panel({
  side,
  title,
  icon,
  chain,
  tag,
  tagTone,
  aside,
  children,
}: {
  side: "From" | "To";
  /** What the box holds, said plainly; the money moves along the path, not across a swap. */
  title?: string;
  icon: ReactNode;
  chain: string;
  tag?: string | undefined;
  tagTone?: "shield" | "public";
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-base/70 px-4 pt-3.5 pb-4 focus-within:border-line-strong">
      <div className="flex items-center justify-between text-xs text-faint">
        <span>{title ?? side}</span>
        {aside && <span className="font-mono">{aside}</span>}
      </div>
      <div className="mt-2.5 flex items-center gap-3">
        <span className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-raised py-1 pr-3 pl-1">
          {icon}
          <span className="text-sm">{chain}</span>
        </span>
        {tag && (
          <span
            className={`text-[0.75rem] font-medium ${tagTone === "public" ? "text-faint" : "text-shield-light"}`}
          >
            {tag}
          </span>
        )}
      </div>
      <div className="mt-3 flex items-baseline gap-3">{children}</div>
    </div>
  );
}

function Unit({ children }: { children: ReactNode }) {
  return <span className="shrink-0 font-mono text-sm text-dim">{children}</span>;
}

/**
 * The likely wait before the payout can go: the anonymity gate at the pool's recent deposit
 * rate, or the ASP review alone in Fast mode. The ASP review runs alongside the wait.
 */
function readyIn(fast: boolean, gateWait: number | null | undefined): string {
  if (fast) return "after the pool check";
  if (gateWait === undefined) return "—";
  return gateWait === null
    ? "quiet pool, no estimate"
    : `about ${duration(gateWait)} · the wait hides you`;
}

/** Full privacy (wait for the crowd) or Fast (go once the ASP approves). */
function PrivacyChoice({ fast, onChange }: { fast: boolean; onChange: (f: boolean) => void }) {
  const opt = (on: boolean, label: string, title: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={fast === on}
      tabIndex={fast === on ? 0 : -1}
      title={title}
      onClick={() => onChange(on)}
      className={`rounded-full px-2.5 py-0.5 transition-colors ${
        fast === on
          ? on
            ? "bg-ember/20 text-ember-light"
            : "bg-shield/20 text-shield-light"
          : "text-faint hover:text-dim"
      }`}
    >
      {label}
    </button>
  );
  return (
    <span
      role="radiogroup"
      aria-label="Privacy"
      className="inline-flex rounded-full border border-line p-0.5 text-xs"
      onKeyDown={(e) => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
        e.preventDefault();
        onChange(!fast);
        const radios = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]');
        radios[fast ? 0 : 1]?.focus();
      }}
    >
      {opt(
        false,
        "Full",
        `Wait for more deposits and ${String(ANONYMITY_GATE_DEFAULTS.minAgeSeconds / 3600)} hours, so the payout hides in a bigger crowd`,
      )}
      {opt(true, "Fast", "Go once the pool check passes; fewer deposits to hide among")}
    </span>
  );
}

function Line({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-faint">{k}</dt>
      <dd className="font-mono text-dim">{v}</dd>
    </div>
  );
}

/** The bridge card's error line: one plain sentence, the raw text a tap away. */
function InlineError({ raw }: { raw: string }) {
  const { text, detail } = plainError(new Error(raw));
  return (
    <div role="alert" className="px-3 pt-3 pb-1 text-center text-sm text-ember-light">
      <p>{text}</p>
      {detail && (
        <details className="mt-1 text-left">
          <summary className="cursor-pointer text-center text-xs text-faint hover:text-dim">
            Details
          </summary>
          <pre className="mt-1 max-h-32 overflow-auto font-mono text-[0.65rem] break-all whitespace-pre-wrap text-faint">
            {detail}
          </pre>
        </details>
      )}
    </div>
  );
}
