"use client";

import Link from "next/link";
import { useState } from "react";

const PATHS = {
  out: {
    label: "To Zcash",
    cta: "Bridge to Zcash",
    href: "/app/bridge?dir=out",
    tone: "text-shield-light",
    steps: [
      ["Deposit", "BNB goes into Privacy Pools. Public, and that's fine."],
      ["Blend", "Underpass waits for 5 later deposits and 24 hours."],
      ["Relay", "A relayer withdraws to a one-time address. You sign nothing."],
      ["Swap", "NEAR Intents swaps privately and pays your shielded address."],
    ],
  },
  in: {
    label: "To BNB Chain",
    cta: "Bridge to BNB Chain",
    href: "/app/bridge?dir=in",
    tone: "text-public-light",
    steps: [
      ["Pay", "Send ZEC from NoirWallet's shielded balance."],
      ["Land", "BNB arrives at a one-time address only your browser holds."],
      ["Pool", "It deposits into Privacy Pools under a one-time account."],
      ["Exit", "Withdraw the note to any address, whenever you like."],
    ],
  },
} as const;

/** Two directions behind one pill switch; the steps re-focus when you change sides. */
export function Directions() {
  const [dir, setDir] = useState<keyof typeof PATHS>("out");
  const path = PATHS[dir];
  return (
    <div>
      <div className="inline-flex rounded-full border border-line bg-raised/80 p-1 backdrop-blur">
        {(Object.keys(PATHS) as (keyof typeof PATHS)[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setDir(k)}
            className={`rounded-full px-5 py-2 text-sm transition-colors ${dir === k ? "bg-fg text-base" : "text-dim hover:text-fg"}`}
          >
            {PATHS[k].label}
          </button>
        ))}
      </div>

      <ol key={dir} className="relative mt-12 grid gap-10 md:grid-cols-4 md:gap-6">
        <span
          aria-hidden
          className="absolute top-[1.15rem] right-[12%] left-[12%] hidden h-px bg-gradient-to-r from-public-light/50 via-ember-light/60 to-shield-light/50 md:block"
        />
        {path.steps.map(([title, body], i) => (
          <li
            key={title}
            className="focus-in relative md:text-center"
            style={{ animationDelay: `${String(i * 120)}ms` }}
          >
            <span
              className={`relative z-10 mx-0 grid size-9 place-items-center rounded-full border border-line-strong bg-base font-mono text-xs md:mx-auto ${path.tone}`}
            >
              {String(i + 1).padStart(2, "0")}
            </span>
            <p className="mt-5 font-display text-2xl tracking-tight uppercase">{title}</p>
            <p className="mt-2 text-sm leading-relaxed text-dim md:mx-auto md:max-w-[15rem]">
              {body}
            </p>
          </li>
        ))}
      </ol>

      <Link href={path.href} className="btn btn-ghost mt-12">
        {path.cta} →
      </Link>
    </div>
  );
}
