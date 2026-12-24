"use client";

import { ZEC_DECIMALS, formatAmount, parseAmount, type Transfer } from "@underpass/core";
import Link from "next/link";
import type { ReactNode } from "react";
import { fmtBnb, fmtUsdt } from "@/lib/format";
import { useSession } from "@/lib/session";
import { groupAttention, listed } from "@/lib/split-view";
import { useConnectZcash, useShieldedBalance, useZcashWallet } from "@/lib/zcash";
import { Roll } from "@/components/landing/roll";

/**
 * The top of Keep: what you hold in shielded Zcash, what is still on its way there, and the
 * three things you do with it. Underpass is a place you keep money, so it opens on the money.
 */
export function KeptBalance({ dir }: { dir: "out" | "in" }) {
  const z = useZcashWallet();
  const connect = useConnectZcash();
  const shielded = useShieldedBalance();
  const s = useSession();

  // Keep transfers still moving on this device, by what was paid in.
  let bnb = 0n;
  let usdt = 0n;
  for (const t of listed(s.transfers)) {
    if (t.direction !== "out" || groupAttention(t, s.transfers) === "done") continue;
    const v = BigInt(t.facts.amountIn ?? "0");
    if (t.facts.payToken === "USDT") usdt += v;
    else bnb += v;
  }
  const onTheWay = [bnb > 0n && fmtBnb(bnb, 4), usdt > 0n && fmtUsdt(usdt)].filter(Boolean);

  const zat = shielded === null ? null : parseAmount(shielded, ZEC_DECIMALS);
  const [whole, frac] = (zat === null ? "0.0000" : formatAmount(zat, ZEC_DECIMALS, 4)).split(".");

  return (
    <section
      aria-label="Kept"
      className="lp-card-in relative mb-5 overflow-hidden rounded-[1.75rem] bg-ink px-6 pt-5 pb-4 text-on-ink"
    >
      <div className="flex items-center justify-between text-[0.8rem] opacity-70">
        <span className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-lime" aria-hidden />
          Kept in shielded Zcash
        </span>
        {onTheWay.length > 0 && <span>+{onTheWay.join(" · ")} on the way</span>}
      </div>
      <div className="mt-2 min-h-[3.75rem]" aria-live="polite">
        {z.isConnected ? (
          <p className="font-display text-[3.4rem] leading-none font-extrabold tracking-tight">
            {whole}
            <span className="opacity-50">.{frac}</span>
            <span className="ml-2 font-mono text-base font-normal opacity-70">ZEC</span>
          </p>
        ) : (
          <button
            type="button"
            onClick={() => void connect().catch(() => undefined)}
            className="mt-2 text-left font-display text-2xl font-extrabold tracking-tight underline-offset-4 hover:underline"
          >
            Connect NoirWallet to see it
          </button>
        )}
      </div>
      <nav aria-label="What to do with it" className="mt-4 grid grid-cols-3 gap-1.5">
        <Action href="/app/keep?dir=out" active={dir === "out"}>
          Keep more
        </Action>
        <Action href="/app/keep?dir=in" active={dir === "in"}>
          Bring back
        </Action>
        <Action href="/app/send">Spend</Action>
      </nav>
    </section>
  );
}

function Action({ href, active, children }: { href: string; active?: boolean; children: string }) {
  return (
    <Link
      prefetch={false}
      href={href}
      replace={href.startsWith("/app/keep")}
      aria-current={active ? "page" : undefined}
      className={`group rounded-full py-2.5 text-center text-[0.85rem] font-medium transition-[background-color,color,transform] duration-500 ease-[var(--ease-spring)] active:scale-95 ${active ? "bg-on-ink text-ink" : "bg-on-ink/10 hover:bg-on-ink/20"}`}
    >
      <Roll>{children}</Roll>
    </Link>
  );
}

/**
 * The way the money goes, stop by stop, in place of a swap arrow. Each stop says where the
 * money is and what that stop does for you.
 */
export function PrivacyPath({ stops }: { stops: readonly { at: string; note: ReactNode }[] }) {
  return (
    <ol className="relative mx-1 my-3 grid grid-cols-3 gap-2 px-2" aria-label="The way it goes">
      {/* The line the stops sit on, from public purple to shielded lime. */}
      <span
        aria-hidden
        className="absolute top-[0.4rem] right-[16%] left-[16%] h-[2px] rounded bg-gradient-to-r from-public via-ember to-shield"
      />
      {stops.map((s, i) => (
        <li key={s.at} className="relative grid justify-items-center gap-1.5 text-center">
          <span
            aria-hidden
            className={`size-[0.85rem] rounded-full border-[3px] border-raised ${i === 0 ? "bg-public" : i === stops.length - 1 ? "bg-shield" : "bg-ember"}`}
          />
          <span className="text-[0.8rem] font-medium">{s.at}</span>
          <span className="text-[0.72rem] leading-snug text-faint">{s.note}</span>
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
      { label: "Your wallet", steps: ["draft", "depositing"] },
      {
        label: "In the pool",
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
        label: "Crossing",
        steps: ["quoting", "withdrawing", "swapping", "holding", "paying_out", "refunded"],
      },
      { label: "Kept", steps: ["delivered", "swept"] },
    ];
  const start = { label: "Your ZEC", steps: ["draft", "funding", "requested", "cancelled"] };
  const crossing = { label: "Crossing", steps: ["swapping", "holding", "received", "refunded"] };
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
        { label: "In the pool", steps: ["depositing", "awaiting_asp", "in_pool", "rejected"] },
        { label: "Delivered", steps: ["exiting", "withdrawn", "ragequitting", "exited", "swept"] },
      ]
    : [
        start,
        crossing,
        { label: "In the pool", steps: ["depositing", "awaiting_asp", "rejected"] },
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
    <div className="px-3 pb-4">
      <p className="eyebrow mb-3">Where your money is</p>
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
                className={`h-1.5 rounded-full ${reached ? "bg-shield" : current ? (failed ? "bg-bad" : "animate-pulse bg-ember") : "bg-fg/10"}`}
              />
              <span
                className={`text-[0.8rem] ${current ? "font-medium text-fg" : reached ? "text-dim" : "text-faint"}`}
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
