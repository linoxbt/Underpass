"use client";

import { WaitChoice } from "@/components/app/wait-choice";
import {
  crowdFor,
  checkExitRecipient,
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
  shieldedPayoutAddress,
  WAIT_DEPOSITS,
  waitRule,
  type Transfer,
} from "@underpass/core";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { erc20Abi } from "viem";
import { useConnectBnb } from "@/components/app/connect";
import { useAccount, useBalance, useGasPrice, useReadContract, useSwitchChain } from "wagmi";
import { BnbIcon, ZecIcon } from "@/components/app/chain-icons";
import { StageBar, StepBadge, Timeline } from "@/components/app/timeline";
import { NotifyToggle } from "@/components/app/notify-toggle";
import { TransferActions } from "@/components/app/transfer-actions";
import { estimateBridgeIn, estimateBridgeOut, USDT_ROUND_TRIP_BPS } from "@/lib/estimate";
import { evidenceRows } from "@/lib/evidence";
import { exitKnown } from "@/lib/flows/exit";
import { createPayLink, startBridgeIn, TransparentRefundNeeded } from "@/lib/flows/in";
import { groupPayAvailable, POCKET_MIN_ZAT, startPocket } from "@/lib/flows/group";
import { draftMayHaveDeposited, holdAvailable, startBridgeOut } from "@/lib/flows/out";
import { ago, cleanAmountInput, duration, fmtZec, fmtOutIn, inTitle, short } from "@/lib/format";
import { watchable } from "@/lib/notify";
import { plainError } from "@/lib/errors";
import { network } from "@/lib/network";
import { atAmount, sizesOf, usePoolNumbers, waitAtRate } from "@/lib/pool-stats";
import { AmountPresets, RareAmount } from "@/components/app/crowd";
// The fee alone needs no Privacy Pools SDK: read it from the SDK-free half of the relayer code.
import { relayerFeeBps } from "@/lib/relayer-details";
import { unlockLabel, useSession } from "@/lib/session";
import { groupAttention, listed } from "@/lib/split-view";
import { useProving } from "@/lib/use-proving";
import { useSendTx } from "@/lib/use-send-tx";
import { useLockedTransferCount } from "@/lib/use-stored-transfers";
import {
  useConnectZcash,
  useShieldedBalance,
  useZcashWallet,
  useZcashWrongNetwork,
} from "@/lib/zcash";
import { KeepNav, KeptBalance, MoneyStages, PrivacyPath } from "@/components/app/kept";
import { Card, CardTitle, onRadioKeys, PageHead } from "@/components/app/ui";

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
  const connectBnb = useConnectBnb();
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
  /** How many later deposits to wait for, as the user picks. */
  const [waitDeposits, setWaitDeposits] = useState<number>(WAIT_DEPOSITS.start);
  const rule = waitRule(waitDeposits);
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
  const sized = atAmount(usdtIn ? poolNumbers?.ppUsdt : poolNumbers?.bnb, wei, rule);
  const paceWait = waitAtRate(usdtIn ? poolNumbers?.ppUsdt : poolNumbers?.bnb, rule);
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
      ? "Check the address"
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
    label: dir === "out" ? "Keep" : "Bring back",
  };
  if (!canBridge(network)) action = { label: "Mainnet only" };
  else if (zcashWrongNetwork) action = { label: `Switch NoirWallet to ${network.network}` };
  else if (dir === "in" && !byLink && !z.isConnected && !refund.address)
    action = refund.bad
      ? { label: "Check the refund address" }
      : {
          label: "Connect NoirWallet",
          run: () => void connectZcash().catch((e: unknown) => setErr(firstLine(e))),
        };
  else if (dir === "in" && !pocketOn && delivery.bad) action = { label: "Check the address" };
  else if (!isConnected) action = { label: "Connect BNB wallet", run: connectBnb };
  else if (chainId !== network.bsc.id)
    action = {
      label: switching ? "Switching…" : "Switch to BNB Chain",
      run: () => switchChain({ chainId: network.bsc.id }),
    };
  else if (!s.vault || s.locked)
    action = {
      label: unlockLabel(s),
      run: () => void s.unlock(),
    };
  else if (pocketOn) {
    if (!pocketZat) action = { label: "Enter amount" };
    else if (pocketZat < POCKET_MIN_ZAT)
      action = { label: `Minimum ${formatAmount(POCKET_MIN_ZAT, ZEC_DECIMALS)} ZEC` };
    else if (z.isConnected && zecHave !== null && pocketZat > zecHave)
      action = { label: "Not enough ZEC" };
    else if (busy) action = { label: "One moment…" };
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
                throw new Error("Use a u1 address.");
              }
              throw e;
            }
          }),
      };
  } else if (dir === "in" && zecText && !amount && !inRate) action = { label: "One moment…" };
  else if (wei === null) action = { label: amount ? "Check the amount" : "Enter amount" };
  else if (!amountOk) {
    const minZec = dir === "in" ? zecForWei(min) : null;
    action = {
      label:
        minZec !== null
          ? `Minimum ≈ ${formatAmount(minZec, ZEC_DECIMALS, 4)} ZEC (${formatAmount(min, BNB_DECIMALS)} BNB)`
          : `Minimum ${formatAmount(min, BNB_DECIMALS)} ${inUnit}`,
    };
  } else if (insufficient) action = { label: `Not enough ${inUnit}` };
  else if (zecShort) action = { label: "Not enough ZEC" };
  else if (noGas) action = { label: "Not enough BNB for gas" };
  else if (dir === "out" && distinctive)
    action = { label: usdtIn ? "Whole dollars only" : "Steps of 0.01" };
  else if (dir === "out" && !payout.address)
    action = { label: payout.bad ? "Check the address" : "Enter address" };
  else if (dir === "out" && splitErr) action = { label: splitErr };
  else if (dir === "out" && !s.pool && network.privacyPools)
    action = s.unlocking
      ? { label: "Sign…" }
      : { label: "Open pool account", run: () => void s.unlock() };
  else if (busy)
    action = {
      label: dir === "out" ? (proving ? "Proving…" : "Confirm…") : "One moment…",
    };
  else if (dir === "out" && openDeposit)
    // A deposit the wallet may already have sent: settle it before offering another, so a
    // retry can't deposit twice.
    action = {
      label: "Open deposit",
      run: () => watch(openDeposit.id, "out"),
    };
  else if (dir === "out" && (current?.zec === undefined || current.swapIn === undefined))
    // The estimate sets the rate floor: no bridge out until there is one.
    action = { label: current?.err ? "No rate" : "One moment…" };
  else if (dir === "out" && !quoteFresh) action = { label: "One moment…" };
  else if (dir === "out")
    action = {
      label: "Keep",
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
              waitDeposits,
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
      label: "Create link",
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
                    waitDeposits,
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
      label: "Bring back",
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
                    waitDeposits,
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
      title={side === "From" ? "Amount" : "Receive"}
      icon={<BnbIcon size={18} />}
      chain="BNB Chain"
      aside={
        side === "From" && (usdtIn ? usdtBal.data !== undefined : balance.data) ? (
          <button
            type="button"
            className="hover:text-fg"
            onClick={() =>
              setAmount(formatAmount(maxOut - (maxOut % roundGrid), BNB_DECIMALS, usdtIn ? 0 : 2))
            }
          >
            Max{" "}
            {formatAmount(
              usdtIn ? (usdtBal.data ?? 0n) : (balance.data?.value ?? 0n),
              BNB_DECIMALS,
              usdtIn ? 2 : 4,
            )}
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
      />
      {side === "From" && usdtOffered ? (
        <div role="group" aria-label="Pay with" className="seg">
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
  const zecPanel = (
    <Panel
      title="Amount"
      icon={<ZecIcon size={18} />}
      chain="Zcash"
      aside={
        zecBalance !== null ? (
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
            Max {zecBalance}
          </button>
        ) : undefined
      }
    >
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
      />
      <Unit>ZEC</Unit>
    </Panel>
  );

  const title = dir === "out" ? "Keep" : "Bring back";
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
      <Layout dir={dir} title={title} side={side}>
        <Progress t={watching} detail={s.live[watching.id]?.detail} onNew={flipTo(dir)} />
      </Layout>
    );
  }

  const outcome = (
    <Card>
      <p className="eyebrow">Receive</p>
      <p className="mt-0.5 text-[13px] text-dim">
        {dir === "out"
          ? "What lands in your Zcash wallet."
          : pocketOn
            ? "What fills your Pocket."
            : "What lands in the pool."}
      </p>
      <p className="num mt-1 truncate text-4xl font-medium tracking-tight">
        {dir === "in" && pocketOn ? (
          pocketZat ? (
            formatAmount(pocketZat, ZEC_DECIMALS, 5)
          ) : (
            "—"
          )
        ) : dir === "in" ? (
          amount || "0"
        ) : quote ? (
          <span data-testid="lands-as" className={quoteFresh ? "" : "text-faint"}>
            {`≈ ${fmtZec(quote.zec, 5).replace(" ZEC", "")}`}
          </span>
        ) : (
          "…"
        )}
        <span className="ml-1.5 text-sm font-normal text-faint">
          {dir === "in" && !pocketOn ? "BNB" : "ZEC"}
        </span>
      </p>
      <div className="mt-6 border-t border-line pt-6">
        <PrivacyPath
          stops={
            dir === "out"
              ? [
                  { at: "Pool", note: "today" },
                  {
                    at: "Crowd",
                    note: fast ? (
                      "—"
                    ) : sized ? (
                      <span className={sized.crowd < 10 ? "text-accent-ink" : ""}>
                        {same ?? sized.crowd}
                      </span>
                    ) : (
                      "—"
                    ),
                  },
                  {
                    at: "Zcash",
                    note: fast
                      ? "soon"
                      : (() => {
                          const w = sized ? sized.wait : paceWait;
                          return w ? `~${duration(w)}` : "—";
                        })(),
                  },
                ]
              : [
                  { at: "NoirWallet", note: "now" },
                  {
                    at: hold && !pocketOn && !byLink ? "Hold" : "Swap",
                    note:
                      hold && !pocketOn && !byLink
                        ? `${String(HOLD_DEFAULTS.minHoldMs / 3_600_000)}–${String(HOLD_DEFAULTS.maxHoldMs / 3_600_000)} h`
                        : quote?.seconds
                          ? `~${duration(quote.seconds)}`
                          : "—",
                  },
                  pocketOn
                    ? { at: "Pocket", note: "NEAR" }
                    : delivery.address
                      ? { at: asUsdt ? "USDT" : "BNB", note: "address" }
                      : { at: "Pool", note: "balance" },
                ]
          }
        />
      </div>
    </Card>
  );

  return (
    <Layout
      dir={dir}
      title={title}
      // One wait on the page: the one for the amount being typed.
      wait={dir === "out" ? (fast ? null : sized?.wait) : undefined}
      amount={`${amount.trim()} ${inUnit}`}
      side={
        <>
          {outcome}
          {isConnected && side}
        </>
      }
    >
      <Card>
        <CardTitle
          about={stage === "amount" ? "amount" : "check"}
          aside={
            <span className="num text-xs text-faint">{stage === "amount" ? "1 / 2" : "2 / 2"}</span>
          }
        >
          {stage === "amount" ? "Amount" : "Check"}
        </CardTitle>
        {stage === "amount" ? (
          <>
            {dir === "in" && (
              <div className="seg mb-4" role="group" aria-label="Who pays">
                <button
                  type="button"
                  onClick={() => {
                    setByLink(false);
                    setPocket(false);
                  }}
                  aria-pressed={!byLink && !pocketOn}
                >
                  NoirWallet
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setByLink(true);
                    setPocket(false);
                  }}
                  aria-pressed={byLink}
                >
                  Pay link
                </button>
                {groupPayAvailable && (
                  <button
                    type="button"
                    onClick={() => {
                      setPocket(true);
                      setByLink(false);
                    }}
                    aria-pressed={pocketOn}
                  >
                    Pocket
                  </button>
                )}
              </div>
            )}
            {dir === "out" ? (
              bnbPanel("From")
            ) : pocketOn ? (
              zecPanel
            ) : (
              <div className="grid gap-2">
                {zecPanel}
                {bnbPanel("To")}
              </div>
            )}
            {/* Shown before the pool numbers load, so the card doesn't move when they arrive. */}
            {dir === "out" && !usdtIn && network.privacyPools && (
              <AmountPresets
                wei={wei}
                onPick={(a) => {
                  setAmount(a);
                  setZecText(null);
                  setErr(null);
                }}
              />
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
            <button
              type="button"
              className="btn btn-primary mt-6 w-full py-3"
              disabled={!amountReady}
              onClick={() => setStage("check")}
            >
              Next
            </button>
          </>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-3 rounded-xl border border-line bg-soft p-4">
              <span className="num text-3xl font-medium tracking-tight">{summary}</span>
              <button
                type="button"
                onClick={() => setStage("amount")}
                className="text-sm text-dim underline-offset-4 hover:text-fg hover:underline"
              >
                Edit
              </button>
            </div>
            {dir === "out" && (
              <div className="mt-5 grid gap-1.5">
                <label htmlFor="keep-recipient" className="text-sm font-medium">
                  {splitOn ? "Addresses" : "Address"}
                </label>
                <input
                  id="keep-recipient"
                  spellCheck={false}
                  autoComplete="off"
                  value={to}
                  onChange={(e) => setRecipient(e.target.value.trim())}
                  placeholder="u1…"
                  className={`field ${payout.bad ? "text-bad" : ""}`}
                />
                {splitOn &&
                  moreTo.map((a, i) => (
                    <span key={i} className="flex items-center gap-2">
                      <input
                        spellCheck={false}
                        autoComplete="off"
                        aria-label={`Address ${String(i + 2)}`}
                        value={a}
                        onChange={(e) =>
                          setMoreTo((m) => m.map((x, j) => (j === i ? e.target.value.trim() : x)))
                        }
                        placeholder="u1…"
                        className="field flex-1"
                      />
                      <button
                        type="button"
                        aria-label={`Remove address ${String(i + 2)}`}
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
                    + Address
                  </button>
                )}
              </div>
            )}

            {dir === "in" && (
              <div className="mt-5 space-y-4">
                {!pocketOn && (
                  <div className="flex items-end gap-2">
                    <label className="grid min-w-0 flex-1 gap-1.5">
                      <span className="text-sm font-medium">Address (optional)</span>
                      <input
                        spellCheck={false}
                        autoComplete="off"
                        value={deliverTo}
                        onChange={(e) => setDeliverTo(e.target.value.trim())}
                        placeholder="0x…"
                        className={`field ${delivery.bad ? "text-bad" : ""}`}
                      />
                    </label>
                    {network.privacyPools?.usdt && (
                      <div role="group" aria-label="Deliver as" className="seg mb-1">
                        {(["BNB", "USDT"] as const).map((tk) => (
                          <button
                            key={tk}
                            type="button"
                            aria-pressed={(tk === "USDT") === asUsdt}
                            onClick={() => setAsUsdt(tk === "USDT")}
                          >
                            {tk}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {!z.isConnected && !byLink && (
                  <label className="grid gap-1.5">
                    <span className="text-sm font-medium">Refund address</span>
                    <input
                      spellCheck={false}
                      autoComplete="off"
                      value={refundTo}
                      onChange={(e) => setRefundTo(e.target.value.trim())}
                      placeholder="u1…"
                      className={`field ${refund.bad ? "text-bad" : ""}`}
                    />
                  </label>
                )}
                {delivery.reason && (
                  <p className={`text-xs ${delivery.bad ? "text-bad" : "text-accent-ink"}`}>
                    {delivery.reason}
                  </p>
                )}
              </div>
            )}

            {((dir === "out" && !usdtIn) || (holdAvailable && !byLink && !pocketOn)) && (
              <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Choices">
                {dir === "out" && !usdtIn && (
                  <button
                    type="button"
                    onClick={() => setSplit((x) => !x)}
                    aria-pressed={split}
                    className="chip"
                  >
                    Split
                  </button>
                )}
                {holdAvailable && !byLink && !pocketOn && (
                  <button
                    type="button"
                    onClick={() => setHold((h) => !h)}
                    aria-pressed={hold}
                    className="chip"
                  >
                    Hold {HOLD_DEFAULTS.minHoldMs / 3_600_000}–{HOLD_DEFAULTS.maxHoldMs / 3_600_000}{" "}
                    h
                  </button>
                )}
                <p className="w-full text-[13px] text-dim">
                  {split && dir === "out" && !usdtIn && hold && holdAvailable
                    ? "Leaves in parts, after a rest out of sight."
                    : split && dir === "out" && !usdtIn
                      ? "Leaves in parts, at different times."
                      : hold && holdAvailable && !byLink && !pocketOn
                        ? "Rests out of sight before it pays out."
                        : "Extra steps that make you harder to match."}
                </p>
              </div>
            )}
            <dl className="mt-5 divide-y divide-line border-y border-line text-sm">
              {dir === "out" ? (
                <>
                  <Line k="Receive" v={quote ? `≈ ${fmtZec(quote.zec, 5)}` : "—"} />
                  <Line
                    k="Fee"
                    v={
                      usdtIn
                        ? `~${(Number(USDT_ROUND_TRIP_BPS) / 100).toFixed(1)}%`
                        : feeBps === null
                          ? "—"
                          : `${(feeBps / 100).toFixed(2)}%`
                    }
                  />
                  {usdtIn && <Line k="Pool" v="ppUSDT" />}
                  <Line
                    k="Privacy"
                    note={
                      fast
                        ? "Leaves once the pool check is done."
                        : "Waits for others to deposit after you."
                    }
                    v={<PrivacyChoice fast={fast} onChange={setFast} />}
                  />
                  {!fast && (
                    <Line
                      k="Deposits"
                      note="More deposits, a larger crowd."
                      v={<WaitChoice value={waitDeposits} onChange={setWaitDeposits} />}
                    />
                  )}
                  {splitOn && (
                    <Line
                      k="Parts"
                      v={
                        splitMost < 2 ? (
                          <span className="text-accent-ink">Too small</span>
                        ) : (
                          <span role="group" aria-label="Parts" className="seg">
                            {Array.from({ length: MAX_SPLIT_PARTS - 1 }, (_, i) => i + 2).map(
                              (n) => (
                                <button
                                  key={n}
                                  type="button"
                                  disabled={n > splitMost}
                                  aria-pressed={n === splitParts}
                                  onClick={() => setParts(n)}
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
                    k="Wait"
                    v={
                      fast ? (
                        <span className="text-accent-ink">Pool check</span>
                      ) : (
                        `${String(rule.minAgeSeconds / 3600)} h+`
                      )
                    }
                  />
                </>
              ) : pocketOn ? (
                <>
                  <Line
                    k="Pay"
                    v={
                      pocketZat ? (
                        z.isConnected && zecHave !== null && pocketZat > zecHave ? (
                          <span className="text-accent-ink">{fmtZec(pocketZat, 5)}</span>
                        ) : (
                          fmtZec(pocketZat, 5)
                        )
                      ) : (
                        "—"
                      )
                    }
                  />
                </>
              ) : (
                <>
                  <Line
                    k="Pay"
                    v={
                      wei !== null && !amountOk && zecForWei(min) !== null ? (
                        <span className="text-accent-ink">
                          ≥ {formatAmount(zecForWei(min) ?? 0n, ZEC_DECIMALS, 4)} ZEC
                        </span>
                      ) : zecShort ? (
                        <span className="text-accent-ink">
                          {quote ? fmtZec(quote.zec, 5) : "—"}
                        </span>
                      ) : quote ? (
                        fmtZec(quote.zec, 5)
                      ) : (
                        "—"
                      )
                    }
                  />
                  {!delivery.address && asUsdt && (
                    <Line k="Address" v={<span className="text-accent-ink">needed</span>} />
                  )}
                  {delivery.address && (
                    <>
                      <Line
                        k="Privacy"
                        note={
                          fast
                            ? "Leaves once the pool check is done."
                            : "Waits for others to deposit after you."
                        }
                        v={<PrivacyChoice fast={fast} onChange={setFast} />}
                      />
                      {!fast && (
                        <Line
                          k="Deposits"
                          note="More deposits, a larger crowd."
                          v={<WaitChoice value={waitDeposits} onChange={setWaitDeposits} />}
                        />
                      )}
                      <Line k="Ready" v={readyIn(fast, sized ? sized.wait : paceWait)} />
                    </>
                  )}
                </>
              )}
            </dl>
            <button
              type="button"
              className="btn btn-primary mt-6 w-full py-3"
              disabled={!action.run || busy}
              onClick={action.run}
            >
              {action.label}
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
                className="mt-3 rounded-xl border border-accent-line bg-accent-wash p-4 text-sm"
              >
                <p id="refund-ask-title" className="font-medium">
                  Refund to t-address?
                </p>
                <p id="refund-ask-text" className="mt-1 text-dim">
                  Public.
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    className="btn btn-ghost flex-1"
                    disabled={busy}
                    onClick={() => setRefundAsk(null)}
                  >
                    Cancel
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
                                  waitDeposits,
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
                    Accept
                  </button>
                </div>
              </div>
            )}
          </>
        )}
        {(err ?? s.error ?? quoteErr) && <InlineError raw={err ?? s.error ?? quoteErr ?? ""} />}
      </Card>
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

/** The page's title and balance, then the form with its outcome and the activity beside it. */
function Layout({
  dir,
  title,
  children,
  side,
  wait,
  amount,
}: {
  dir: Dir;
  title: string;
  wait?: number | null | undefined;
  amount?: string | undefined;
  children: ReactNode;
  side: ReactNode;
}) {
  return (
    <>
      <PageHead
        title={title}
        about={dir === "out" ? "keep" : "bringBack"}
        aside={<KeepNav dir={dir} />}
      />
      <KeptBalance wait={wait} amount={amount} />
      <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr] lg:items-start">
        <div className="min-w-0">{children}</div>
        <aside className="grid min-w-0 gap-5 lg:sticky lg:top-24">{side}</aside>
      </div>
    </>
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
  const connectBnb = useConnectBnb();
  // Those waiting for the user first, then the moving ones, then the latest finished.
  const shown = listed(s.transfers);
  const att = (t: Transfer) => groupAttention(t, s.transfers);
  const list = [
    ...shown.filter((t) => att(t) === "action"),
    ...shown.filter((t) => att(t) === "moving"),
    ...shown.filter((t) => att(t) === "done").slice(0, 4),
  ];
  return (
    <Card>
      <CardTitle
        about="recent"
        aside={
          s.transfers.length > 0 && (
            <Link prefetch={false} href="/app/activity" className="link-accent text-sm">
              All
            </Link>
          )
        }
      >
        Activity
      </CardTitle>
      {list.length === 0 ? (
        <p className="text-sm text-faint">
          {s.vault && !s.locked ? (
            "None"
          ) : (
            <button
              type="button"
              onClick={() => (isConnected ? void s.unlock() : connectBnb())}
              disabled={s.unlocking}
              className="text-left text-accent-ink underline-offset-4 hover:underline disabled:opacity-60"
            >
              {s.unlocking
                ? "Sign…"
                : isConnected
                  ? stored
                    ? `Unlock (${String(stored)})`
                    : "Unlock"
                  : "Connect"}
            </button>
          )}
        </p>
      ) : (
        <ul className="-mx-3 space-y-1">
          {list.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => onPick(t)}
                aria-current={t.id === current ? "true" : undefined}
                className={`w-full space-y-2.5 rounded-xl px-3 py-3 text-left transition-colors ${t.id === current ? "bg-soft" : "hover:bg-soft"}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm">
                    {t.facts.splitIndex
                      ? `Part ${String(t.facts.splitIndex)}/${String(t.facts.splitCount ?? t.facts.splitIndex)}`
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
    </Card>
  );
}

/** Each public step so far with its explorer link, so the proof is in sight while it runs. */
function ProofLinks({ t }: { t: Transfer }) {
  const rows = evidenceRows(t);
  if (rows.length === 0) return null;
  return (
    // Closed by default, so the deposit and the payout aren't side by side on screen.
    <details className="group mt-5 border-t border-line pt-4">
      <summary className="eyebrow flex cursor-pointer list-none items-center justify-between">
        Proof
        <span className="text-faint group-open:hidden">Show</span>
        <span className="hidden text-faint group-open:inline">Hide</span>
      </summary>
      <p className="mt-1.5 text-xs text-accent-ink">Private</p>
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
  return (
    <>
      <Card>
        <CardTitle aside={<StepBadge t={t} />}>
          {out ? `${fmtOutIn(t.facts)} → ZEC` : inTitle(t.facts)}
        </CardTitle>
        <MoneyStages t={t} />
        <div className="border-t border-line pt-5">
          <Timeline t={t} detail={detail} />
          <TransferActions t={t} />
        </div>
        <ProofLinks t={t} />
        <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-sm">
          <Link
            prefetch={false}
            href={`/app/transfer?id=${t.id}`}
            className="text-dim hover:text-fg"
          >
            Details
          </Link>
          <button type="button" onClick={onNew} className="text-dim hover:text-fg">
            New
          </button>
        </div>
      </Card>
      {!isTerminal(t) && (
        <div className="mt-5 space-y-3 text-center">
          <p className="text-xs text-faint">Keep this tab open</p>
          {watchable(t) && <NotifyToggle variant="inline" />}
        </div>
      )}
    </>
  );
}

/** One amount: its name, its chain, the balance to pick from, and the figure. */
function Panel({
  title,
  icon,
  chain,
  aside,
  children,
}: {
  title: string;
  icon: ReactNode;
  chain: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="amount">
      <div className="flex items-center justify-between gap-3 text-xs text-dim">
        <span className="flex items-center gap-1.5">
          {icon}
          <span className="sr-only">{title}, </span>
          {chain}
        </span>
        {aside && <span className="num">{aside}</span>}
      </div>
      <div className="mt-2 flex items-center gap-3">{children}</div>
    </div>
  );
}

function Unit({ children }: { children: ReactNode }) {
  return <span className="shrink-0 text-sm text-dim">{children}</span>;
}

/**
 * The likely wait before the payout can go: the anonymity gate at the pool's recent deposit
 * rate, or the ASP review alone in Fast mode. The ASP review runs alongside the wait.
 */
function readyIn(fast: boolean, gateWait: number | null | undefined): string {
  if (fast) return "soon";
  if (gateWait === undefined) return "—";
  return gateWait === null ? "—" : `~${duration(gateWait)}`;
}

/** Fast leaves as soon as the pool's check is done; Private waits for later deposits first. */
function PrivacyChoice({ fast, onChange }: { fast: boolean; onChange: (fast: boolean) => void }) {
  return (
    <span role="radiogroup" aria-label="Privacy" className="seg" onKeyDown={onRadioKeys}>
      {(
        [
          [false, "Private"],
          [true, "Fast"],
        ] as const
      ).map(([v, name]) => (
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={fast === v}
          tabIndex={fast === v ? 0 : -1}
          onClick={() => onChange(v)}
        >
          {name}
        </button>
      ))}
    </span>
  );
}

function Line({ k, v, note }: { k: string; v: ReactNode; note?: string }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-2">
      <dt className="min-w-0 text-dim">
        {k}
        {note && <span className="mt-0.5 block text-[13px] leading-snug text-faint">{note}</span>}
      </dt>
      <dd className="num text-right">{v}</dd>
    </div>
  );
}

/** The bridge card's error line: one plain sentence, the raw text a tap away. */
function InlineError({ raw }: { raw: string }) {
  const { text, detail } = plainError(new Error(raw));
  return (
    <div role="alert" className="mt-4 text-center text-sm text-accent-ink">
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
