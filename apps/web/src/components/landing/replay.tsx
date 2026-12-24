"use client";

import { useEffect, useState, type ReactNode } from "react";
import { bscTx, short } from "@/lib/format";
import { FILL, PAYOUTS, WAIT_MINUTES } from "@/lib/replay";

const clock = (iso: string) => `${iso.slice(11, 19)} UTC`;

function Tx({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="lp-link">
      {children}
    </a>
  );
}

const STEPS: { at: string; did: string; seen: ReactNode }[] = [
  {
    at: clock(FILL.time),
    did: `Approve once in NoirWallet: ${FILL.zec} ZEC into a Pocket.`,
    seen: (
      <>
        <Tx href={`https://blockchair.com/zcash/transaction/${FILL.txid}`}>
          {FILL.zec} ZEC leaves Zcash&apos;s shielded pool
        </Tx>
        . No sender is listed.
      </>
    ),
  },
  {
    at: `${String(WAIT_MINUTES)} minutes`,
    did: "The ZEC waits on NEAR's private shard.",
    seen: "The shard doesn't publish its balances or transfers.",
  },
  ...PAYOUTS.map((p, i) => ({
    at: clock(p.time),
    did: `Pay person ${String(i + 1)} exactly ${p.usdt} USDT.`,
    seen: (
      <>
        <Tx href={bscTx(p.hash)}>
          NEAR Intents pays {short(p.to)} {p.usdt} USDT
        </Tx>
        . The payer isn&apos;t in the transaction.
      </>
    ),
  })),
];

const STEP_MS = 2200;

/** The recorded payment, step by step. "Play" walks through it; every step stays readable. */
export function Replay() {
  // null: nothing playing, everything shown.
  const [at, setAt] = useState<number | null>(null);

  useEffect(() => {
    if (at === null) return;
    const id = setTimeout(() => setAt(at + 1 < STEPS.length ? at + 1 : null), STEP_MS);
    return () => clearTimeout(id);
  }, [at]);

  return (
    <section className="mt-12" aria-label="The payment, replayed">
      <button type="button" className="lp-pill" onClick={() => setAt(0)}>
        {at === null ? "Play" : "Restart"}
      </button>
      <div className="mt-8 hidden grid-cols-[8.5rem_1fr_1fr] gap-5 px-5 text-[0.8rem] font-semibold text-faint md:grid">
        <span>When</span>
        <span>What the payer did</span>
        <span>What anyone can see</span>
      </div>
      <ol className="mt-4 space-y-2.5">
        {STEPS.map((s, i) => (
          <li
            key={s.at}
            className={`lp-card grid gap-x-5 gap-y-2 px-5 py-4 shadow-[inset_0_0_0_1.5px_transparent] transition-[opacity,box-shadow] duration-500 md:grid-cols-[8.5rem_1fr_1fr] ${
              at !== null && i > at ? "opacity-20" : ""
            } ${at === i ? "shadow-[inset_0_0_0_1.5px_var(--color-ink)]" : ""}`}
          >
            <span className="lp-mono text-[0.75rem] leading-6 text-faint">{s.at}</span>
            <span className="text-[0.95rem] leading-6 font-medium">{s.did}</span>
            <span className="lp-sub text-[0.95rem] leading-6">{s.seen}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
