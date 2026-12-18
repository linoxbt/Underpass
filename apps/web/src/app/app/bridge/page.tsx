"use client";

import {
  BNB_DECIMALS,
  HOLD_DEFAULTS,
  canBridge,
  formatAmount,
  isTerminal,
  parseAmount,
  shieldedPayoutAddress,
} from "@underpass/core";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAccount, useBalance } from "wagmi";
import { BnbIcon, ZecIcon } from "@/components/app/chain-icons";
import { estimateBridgeIn, estimateBridgeOut } from "@/lib/estimate";
import { startBridgeIn } from "@/lib/flows/in";
import { holdAvailable, startBridgeOut } from "@/lib/flows/out";
import { duration, fmtZec } from "@/lib/format";
import { network } from "@/lib/network";
import { useSession } from "@/lib/session";
import { useProving } from "@/lib/use-proving";
import { useSendTx } from "@/lib/use-send-tx";
import { NOIR_WALLET, useZcashWallet } from "@/lib/zcash";

type Dir = "out" | "in";

export default function BridgePage() {
  return (
    <Suspense>
      <Bridge />
    </Suspense>
  );
}

const firstLine = (e: unknown) =>
  e instanceof Error ? (e.message.split("\n")[0] ?? "") : String(e);

function Bridge() {
  const params = useSearchParams();
  const router = useRouter();
  const dir: Dir = params.get("dir") === "in" ? "in" : "out";
  const flip = () => router.replace(`/app/bridge?dir=${dir === "out" ? "in" : "out"}`);

  const s = useSession();
  const z = useZcashWallet();
  const { address, isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const balance = useBalance({ address, chainId: network.bsc.id, query: { enabled: isConnected } });
  const sendTx = useSendTx();
  const proving = useProving();

  const [amount, setAmount] = useState("0.05");
  const [recipient, setRecipient] = useState("");
  const [hold, setHold] = useState(false);
  const [quoted, setQuoted] = useState<{
    key: string;
    zec?: bigint;
    seconds?: number | null;
    err?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const wei = parseAmount(amount, BNB_DECIMALS);
  const min = network.privacyPools?.nativeMinDepositWei ?? 0n;
  const amountOk = wei !== null && wei >= min;

  const to = recipient || z.shieldedAddress || "";
  const payout = useMemo(() => {
    if (!to) return { address: null, bad: false };
    try {
      return { address: shieldedPayoutAddress(to, network.network), bad: false };
    } catch {
      return { address: null, bad: true };
    }
  }, [to]);
  const refund = z.shieldedAddress ?? z.transparentAddress;
  const quoteTarget = dir === "out" ? payout.address : refund;

  // A quote belongs to the inputs it was asked for; a stale one is simply not shown.
  const quoteKey = `${dir}|${String(wei)}|${quoteTarget ?? ""}`;
  const current = quoted?.key === quoteKey ? quoted : null;
  const quote =
    current?.zec !== undefined ? { zec: current.zec, seconds: current.seconds ?? null } : null;
  const quoteErr = current?.err ?? null;

  useEffect(() => {
    if (!amountOk || wei === null || !quoteTarget || !canBridge(network)) return;
    let live = true;
    const h = window.setTimeout(() => {
      const q =
        dir === "out"
          ? estimateBridgeOut(wei, quoteTarget).then((r) => ({ zec: r.zecOut, seconds: r.seconds }))
          : estimateBridgeIn(wei, quoteTarget).then((r) => ({ zec: r.zecIn, seconds: r.seconds }));
      q.then((r) => live && setQuoted({ key: quoteKey, ...r })).catch(
        (e: unknown) => live && setQuoted({ key: quoteKey, err: firstLine(e) }),
      );
    }, 450);
    return () => {
      live = false;
      window.clearTimeout(h);
    };
  }, [dir, wei, amountOk, quoteTarget, quoteKey]);

  const go = (f: () => Promise<{ id: string }>) => {
    setBusy(true);
    setErr(null);
    f()
      .then((t) => router.push(`/app/transfer?id=${t.id}`))
      .catch((e: unknown) => setErr(firstLine(e)))
      .finally(() => setBusy(false));
  };

  // One button walks the user through whatever is missing, like any bridge.
  let action: { label: string; run?: (() => void) | undefined } = { label: "Bridge" };
  if (!canBridge(network)) action = { label: "Mainnet only" };
  else if (dir === "in" && !z.isConnected)
    action = {
      label: "Connect NoirWallet",
      run: () => void z.connect(NOIR_WALLET).catch((e: unknown) => setErr(firstLine(e))),
    };
  else if (!isConnected) action = { label: "Connect BNB wallet", run: openConnectModal };
  else if (!s.vault)
    action = { label: s.unlocking ? "Sign in your wallet…" : "Unlock", run: () => void s.unlock() };
  else if (!amountOk) action = { label: `Minimum ${formatAmount(min, BNB_DECIMALS)} BNB` };
  else if (dir === "out" && !payout.address)
    action = { label: payout.bad ? "Shielded address only" : "Enter a Zcash address" };
  else if (dir === "out" && !s.pool) action = { label: "Opening pool account…" };
  else if (busy)
    action = {
      label: dir === "out" ? (proving ? "Proving…" : "Confirm in wallet…") : "Locking quote…",
    };
  else if (dir === "out")
    action = {
      label: "Bridge to Zcash",
      run: () =>
        go(async () => {
          if (!s.vault || !s.pool || !s.owner || !sendTx || wei === null || !payout.address)
            throw new Error("Not ready");
          const t = await startBridgeOut(
            { vault: s.vault, pool: s.pool, owner: s.owner },
            { amountWei: wei, zcashRecipient: payout.address, hold },
            sendTx,
          );
          s.upsert(t);
          return t;
        }),
    };
  else
    action = {
      label: "Bridge to BNB Chain",
      run: () =>
        go(async () => {
          if (!s.vault || wei === null) throw new Error("Not ready");
          const t = await startBridgeIn({ vault: s.vault }, { depositWei: wei, zcash: z });
          s.upsert(t);
          return t;
        }),
    };

  const open = s.transfers.filter((t) => !isTerminal(t)).length;
  const bnbPanel = (side: "From" | "To") => (
    <Panel
      side={side}
      icon={<BnbIcon />}
      chain="BNB Chain"
      tag={side === "To" ? "private pool" : undefined}
      aside={
        side === "From" && balance.data
          ? `Balance ${formatAmount(balance.data.value, BNB_DECIMALS, 4)}`
          : undefined
      }
    >
      <input
        aria-label="BNB amount"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
        className="w-full min-w-0 bg-transparent font-display text-4xl tracking-tight outline-none"
      />
      <Unit>BNB</Unit>
    </Panel>
  );
  const zecPanel = (side: "From" | "To") => (
    <Panel side={side} icon={<ZecIcon />} chain="Zcash" tag="shielded">
      <span
        className={`w-full truncate font-display text-4xl tracking-tight ${quote ? "" : "text-faint"}`}
      >
        {quote ? fmtZec(quote.zec, 5).replace(" ZEC", "") : "0.0"}
      </span>
      <Unit>ZEC</Unit>
    </Panel>
  );

  return (
    <div className="mx-auto max-w-[30rem] pt-2 sm:pt-8">
      <div className="relative">
        <div
          aria-hidden
          className="eclipse pointer-events-none absolute top-1/2 left-1/2 -z-10 size-[34rem] -translate-x-1/2 -translate-y-1/2 opacity-40 blur-3xl"
        />
        <div className="glass rounded-[1.75rem] p-2.5 shadow-2xl shadow-black/60">
          <div className="flex items-center justify-between px-3 pt-2 pb-3">
            <h1 className="font-display text-lg tracking-tight">Bridge</h1>
            {dir === "out" && holdAvailable && (
              <button
                type="button"
                onClick={() => setHold((h) => !h)}
                className={`rounded-full border px-3 py-1 font-mono text-[0.68rem] tracking-wider uppercase transition-colors ${hold ? "border-shield-light/60 text-shield-light" : "border-line text-faint hover:text-dim"}`}
              >
                Delay {HOLD_DEFAULTS.minHoldMs / 3_600_000}–{HOLD_DEFAULTS.maxHoldMs / 3_600_000} h
              </button>
            )}
          </div>

          {dir === "out" ? bnbPanel("From") : zecPanel("From")}

          <div className="relative z-10 -my-3 flex justify-center">
            <button
              type="button"
              onClick={flip}
              aria-label="Switch direction"
              className="group grid size-11 place-items-center rounded-2xl border-4 border-base bg-raised text-dim transition-colors hover:text-fg"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-5 transition-transform duration-500 group-hover:rotate-180"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" />
              </svg>
            </button>
          </div>

          {dir === "out" ? zecPanel("To") : bnbPanel("To")}

          {dir === "out" && (
            <div className="mt-2 rounded-2xl border border-line bg-fg/[0.02] px-4 py-3">
              <input
                aria-label="Zcash recipient"
                spellCheck={false}
                value={recipient}
                onChange={(e) => setRecipient(e.target.value.trim())}
                placeholder={z.shieldedAddress ?? "Recipient · u1… shielded address"}
                className={`w-full bg-transparent font-mono text-sm outline-none placeholder:text-faint ${payout.bad ? "text-bad" : ""}`}
              />
            </div>
          )}

          <dl className="space-y-2 px-3 pt-4 pb-1 text-sm">
            {dir === "out" ? (
              <>
                <Line k="Relayer fee" v="0.10%" />
                <Line k="Release" v="5 deposits · 24 h" />
                <Line k="Swap" v={quote?.seconds ? `~${duration(quote.seconds)}` : "—"} />
              </>
            ) : (
              <>
                <Line k="Lands as" v="pool note" />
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
            {action.label}
          </button>
          {(err ?? s.error ?? quoteErr) && (
            <p className="px-3 pt-3 pb-1 text-center text-sm text-ember-light">
              {err ?? s.error ?? quoteErr}
            </p>
          )}
        </div>
      </div>

      {open > 0 && (
        <Link
          href="/app/activity"
          className="mt-5 flex items-center justify-center gap-2 text-sm text-dim hover:text-fg"
        >
          <span className="size-1.5 animate-pulse rounded-full bg-ember-light" />
          {open} in progress →
        </Link>
      )}
    </div>
  );
}

function Panel({
  side,
  icon,
  chain,
  tag,
  aside,
  children,
}: {
  side: "From" | "To";
  icon: ReactNode;
  chain: string;
  tag?: string | undefined;
  aside?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-base/70 px-4 pt-3.5 pb-4">
      <div className="flex items-center justify-between text-xs text-faint">
        <span>{side}</span>
        {aside && <span className="font-mono">{aside}</span>}
      </div>
      <div className="mt-2.5 flex items-center gap-3">
        <span className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-raised py-1 pr-3 pl-1">
          {icon}
          <span className="text-sm">{chain}</span>
        </span>
        {tag && (
          <span className="font-mono text-[0.65rem] tracking-wider text-shield-light uppercase">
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

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-faint">{k}</dt>
      <dd className="font-mono text-dim">{v}</dd>
    </div>
  );
}
