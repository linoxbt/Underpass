"use client";

import { ZEC_DECIMALS, formatAmount, parseAmount } from "@underpass/core";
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
