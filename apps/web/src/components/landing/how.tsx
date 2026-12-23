"use client";

import Link from "next/link";
import { useState } from "react";

const PATHS = {
  out: {
    label: "To Zcash",
    href: "/app/bridge?dir=out",
    cta: "Keep in Zcash",
    steps: [
      ["Deposit", "Your BNB goes into Privacy Pools on BNB Chain."],
      ["Blend", "It waits for 5 more deposits and 24 hours."],
      ["Relay", "A relayer withdraws it to a one-time address."],
      ["Arrive", "NEAR Intents swaps it and pays your shielded address."],
    ],
  },
  in: {
    label: "To BNB Chain",
    href: "/app/bridge?dir=in",
    cta: "Bring back to BNB Chain",
    steps: [
      ["Send", "Send ZEC from NoirWallet's shielded balance."],
      ["Land", "BNB arrives at a one-time address only your browser holds."],
      ["Pool", "It goes into Privacy Pools under a one-time account."],
      ["Withdraw", "Take your private balance to any address, whenever you like."],
    ],
  },
} as const;

/*
 * The four steps sit around a U: down into the underpass, across, and back up. Dots mark
 * where each step sits on the curve; the text stays outside it. Values are percentages of
 * the 1000x400 drawing.
 */
const DOTS = [
  [210, 30],
  [420, 250],
  [580, 250],
  [790, 30],
] as const;
const LABELS = [
  { left: 0, top: 4, align: "right" },
  { left: 27, top: 68, align: "right" },
  { left: 54, top: 68, align: "left" },
  { left: 81, top: 4, align: "left" },
] as const;

export function How() {
  const [dir, setDir] = useState<keyof typeof PATHS>("out");
  const path = PATHS[dir];
  return (
    <div>
      <div className="flex justify-center">
        <div className="inline-flex rounded-full border border-white/10 bg-white/[0.04] p-1">
          {(Object.keys(PATHS) as (keyof typeof PATHS)[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setDir(k)}
              className={`rounded-full px-4 py-1.5 text-[0.8rem] transition-colors ${dir === k ? "bg-white text-black" : "text-white/60 hover:text-white"}`}
            >
              {PATHS[k].label}
            </button>
          ))}
        </div>
      </div>

      {/* desktop: steps around the U */}
      <div key={dir} className="relative mt-16 hidden aspect-[1000/400] md:block">
        <svg viewBox="0 0 1000 400" className="absolute inset-0 size-full" aria-hidden>
          <defs>
            <linearGradient id="lp-u" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0.15" stopColor="#ff7a2e" stopOpacity="0.2" />
              <stop offset="0.3" stopColor="#ff7a2e" stopOpacity="0.85" />
              <stop offset="0.5" stopColor="#ffd2a8" />
              <stop offset="0.7" stopColor="#ff7a2e" stopOpacity="0.85" />
              <stop offset="0.85" stopColor="#ff7a2e" stopOpacity="0.2" />
            </linearGradient>
          </defs>
          <path
            d="M150 30 L210 30 C 300 30, 300 250, 420 250 L 580 250 C 700 250, 700 30, 790 30 L850 30"
            fill="none"
            stroke="url(#lp-u)"
            strokeWidth="1.2"
            strokeDasharray="1200"
            strokeDashoffset="1200"
            style={{ animation: "lp-dash 2.4s cubic-bezier(0.4,0,0.2,1) forwards" }}
          />
          {DOTS.map(([x, y], i) => (
            <g key={i} className="lp-rise" style={{ animationDelay: `${String(300 + i * 220)}ms` }}>
              <circle cx={x} cy={y} r="9" fill="#ff7a2e" opacity="0.18" />
              <circle cx={x} cy={y} r="3.5" fill="#ffd2a8" />
            </g>
          ))}
        </svg>
        {path.steps.map(([title, body], i) => {
          const l = LABELS[i];
          if (!l) return null;
          return (
            <div
              key={title}
              className={`lp-rise absolute w-[19%] ${l.align === "right" ? "text-right" : ""}`}
              style={{
                left: `${String(l.left)}%`,
                top: `${String(l.top)}%`,
                animationDelay: `${String(300 + i * 220)}ms`,
              }}
            >
              <p className="text-[0.95rem] tracking-tight">
                <span className="lp-mono text-white/45">{String(i + 1).padStart(2, "0")} · </span>
                {title}
              </p>
              <p className="lp-sub mt-1.5 text-[0.82rem] leading-relaxed">{body}</p>
            </div>
          );
        })}
      </div>

      {/* mobile: a plain list */}
      <ol key={`${dir}-m`} className="mt-12 space-y-7 md:hidden">
        {path.steps.map(([title, body], i) => (
          <li
            key={title}
            className="lp-rise border-l border-[#ff7a2e]/50 pl-4"
            style={{ animationDelay: `${String(i * 120)}ms` }}
          >
            <p className="tracking-tight">
              <span className="lp-mono text-white/45">{String(i + 1).padStart(2, "0")} · </span>
              {title}
            </p>
            <p className="lp-sub mt-1 text-sm leading-relaxed">{body}</p>
          </li>
        ))}
      </ol>

      <div className="mt-12 flex justify-center">
        <Link href={path.href} className="lp-pill">
          {path.cta}
        </Link>
      </div>
    </div>
  );
}
