"use client";

import {
  STANDARD_WAIT,
  ZEC_DECIMALS,
  formatAmount,
  parseAmount,
  type Transfer,
} from "@underpass/core";
import Link from "next/link";
import type { ReactNode } from "react";
import { Stat, StatStrip } from "@/components/app/ui";
import { duration, fmtBnb, fmtUsdt } from "@/lib/format";
import { holdings } from "@/lib/holdings";
import { usePoolNumbers, waitAtRate } from "@/lib/pool-stats";
import { useSession } from "@/lib/session";
import { groupAttention } from "@/lib/split-view";
import { useConnectZcash, useShieldedBalance, useZcashWallet } from "@/lib/zcash";

/** Keep, Bring back and Spend: the three things you do with the money, one tap apart. */
export function KeepNav({ dir }: { dir: "out" | "in" }) {
  return (
    <nav aria-label="Actions" className="seg text-sm">
      <Link
        prefetch={false}
        replace
        href="/app/keep?dir=out"
        aria-current={dir === "out" ? "page" : undefined}
      >
        Keep
      </Link>
      <Link
        prefetch={false}
        replace
        href="/app/keep?dir=in"
        aria-current={dir === "in" ? "page" : undefined}
      >
        Bring back
      </Link>
      <Link prefetch={false} href="/app/send">
        Spend
      </Link>
    </nav>
  );
}

/** The connected Zcash wallet's shielded balance, or the button that connects one. */
export function KeptValue() {
  const z = useZcashWallet();
  const connect = useConnectZcash();
  const shielded = useShieldedBalance();
  const zat = shielded === null ? null : parseAmount(shielded, ZEC_DECIMALS);
  return (
    <span aria-live="polite">
      {z.isConnected ? (
        <>
          {zat === null ? "…" : formatAmount(zat, ZEC_DECIMALS, 4)}
          <span className="ml-1 text-xs font-normal text-faint">ZEC</span>
        </>
      ) : (
        <button
          type="button"
          onClick={() => void connect().catch(() => undefined)}
          className="font-sans text-[16px] font-medium text-accent-ink underline-offset-4 hover:underline"
        >
          Connect
        </button>
      )}
    </span>
  );
}

/**
 * The top of Keep: what you hold in shielded Zcash, what is still on its way there, and the
 * crowd it hides in. Underpass is a place you keep money, so it opens on the money.
 */
export function KeptBalance({
  wait,
  amount,
}: {
  /** The wait for the amount being typed, once there is one; without it, the pool's own pace. */
  wait?: number | null | undefined;
  /** That amount, shown under the wait it belongs to. */
  amount?: string | undefined;
}) {
  const s = useSession();
  const pool = usePoolNumbers();
  const waits = wait === undefined ? waitAtRate(pool?.bnb, STANDARD_WAIT) : wait;

  // Keep transfers still moving on this device, by what was paid in.
  const { bnb, usdt, count: moving } = holdings(s.transfers).toZcash;

  return (
    <div className="mb-5">
      <StatStrip label="Kept">
        <Stat label="Kept" about="kept" value={<KeptValue />} sub="Zcash" />
        <Stat
          label="On the way"
          value={
            bnb > 0n || usdt === 0n ? (
              <>
                {bnb > 0n ? fmtBnb(bnb, 4).replace(" BNB", "") : "0"}
                <span className="ml-1 text-xs font-normal text-faint">BNB</span>
              </>
            ) : (
              fmtUsdt(usdt)
            )
          }
          sub={
            bnb > 0n && usdt > 0n
              ? `+ ${fmtUsdt(usdt)}`
              : `${String(moving)} ${moving === 1 ? "transfer" : "transfers"}`
          }
        />
        <Stat label="Pool" value={pool ? pool.bnb.total : "…"} sub="deposits" />
        <Stat
          label="Wait"
          value={waits ? `~${duration(waits)}` : pool ? "—" : "…"}
          sub={wait === undefined || !amount ? "now" : `for ${amount}`}
        />
      </StatStrip>
    </div>
  );
}

/** The way the money goes, stop by stop: where it is, and what that stop does for you. */
export function PrivacyPath({ stops }: { stops: readonly { at: string; note: ReactNode }[] }) {
  return (
    <ol className="relative grid grid-cols-3" aria-label="Path">
      <span aria-hidden className="absolute top-[5px] right-[16.6%] left-[16.6%] h-px bg-accent" />
      {stops.map((s, i) => (
        <li key={s.at} className="relative grid justify-items-center gap-1 text-center">
          <span
            aria-hidden
            className={`mb-1 size-[11px] rounded-full border-2 ${i === stops.length - 1 ? "border-ok bg-ok" : "border-accent bg-accent"}`}
          />
          <span className="text-sm font-medium">{s.at}</span>
          <span className="num text-xs text-dim">{s.note}</span>
        </li>
      ))}
    </ol>
  );
}

type Stage = { label: string; steps: readonly string[] };

/** Where the money is, by stored step. Side paths (a refund, a take-back) sit with their stage. */
function stagesFor(t: Transfer): Stage[] {
  if (t.direction === "out")
    return [
      { label: "Wallet", steps: ["draft", "depositing"] },
      {
        label: "Pool",
        steps: [
          "awaiting_asp",
          "gated",
          "splitting",
          "split",
          "rejected",
          "ragequitting",
          "exited",
        ],
      },
      {
        label: "Swap",
        steps: ["quoting", "withdrawing", "swapping", "holding", "paying_out", "refunded"],
      },
      { label: "Kept", steps: ["delivered", "swept"] },
    ];
  const start = { label: "ZEC", steps: ["draft", "funding", "requested", "cancelled"] };
  const crossing = { label: "Swap", steps: ["swapping", "holding", "received", "refunded"] };
  if (t.facts.pocket || t.facts.group)
    return [
      start,
      crossing,
      t.facts.group
        ? { label: "Paid", steps: ["paying_group", "paid", "pocket", "swept"] }
        : { label: "Pocket", steps: ["pocket", "paying_group", "paid", "swept"] },
    ];
  return t.facts.deliverTo
    ? [
        start,
        crossing,
        { label: "Pool", steps: ["depositing", "awaiting_asp", "in_pool", "rejected"] },
        { label: "Delivered", steps: ["exiting", "withdrawn", "ragequitting", "exited", "swept"] },
      ]
    : [
        start,
        crossing,
        { label: "Pool", steps: ["depositing", "awaiting_asp", "rejected"] },
        {
          label: "Kept",
          steps: ["in_pool", "exiting", "withdrawn", "ragequitting", "exited", "swept"],
        },
      ];
}

/** Where your money is now, as a row of stages: reached, current, still to come. */
export function MoneyStages({ t }: { t: Transfer }) {
  const s = useSession();
  const stages = stagesFor(t);
  const step = t.step === "failed" ? (t.resumeStep ?? "draft") : t.step;
  const found = stages.findIndex((x) => x.steps.includes(step));
  const done = groupAttention(t, s.transfers) === "done";
  const at = found < 0 ? 0 : found;
  const failed = t.step === "failed" || t.step === "rejected";
  return (
    <div className="mb-5">
      <ol
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${String(stages.length)}, 1fr)` }}
      >
        {stages.map((x, i) => {
          const reached = done ? i <= at : i < at;
          const current = !done && i === at;
          return (
            <li key={x.label} aria-current={current ? "step" : undefined} className="grid gap-2">
              <span
                className={`h-1 rounded-full ${reached ? "bg-ok" : current ? (failed ? "bg-bad" : "animate-pulse-dot bg-accent") : "bg-line"}`}
              />
              <span
                className={`text-xs ${current ? "font-medium text-fg" : reached ? "text-dim" : "text-faint"}`}
              >
                {x.label}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
