"use client";

import { ANONYMITY_GATE_DEFAULTS as WAIT, RELEASE_DELAY } from "@underpass/core";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { between } from "@/lib/format";

const STEPS = [
  ["Deposit", "Your BNB goes into Privacy Pools on BNB Chain."],
  [
    "Blend",
    `It waits for ${String(WAIT.minLaterDeposits)} more deposits and ${String(WAIT.minAgeSeconds / 3600)} hours, then ${between(RELEASE_DELAY.minSeconds, RELEASE_DELAY.maxSeconds)} more at random.`,
  ],
  ["Relay", "A relayer withdraws it to a one-time address."],
  ["Arrive", "NEAR Intents swaps it and pays your shielded address."],
] as const;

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
  // The drawing animates once it scrolls into view, not on load when no one can see it.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          el.classList.add("is-in");
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="lp-how">
      {/* desktop: steps around the U */}
      <div className="relative mt-4 hidden aspect-[1000/400] md:block">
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
            className="lp-dash-path"
          />
          {DOTS.map(([x, y], i) => (
            <g key={i} className="lp-rise" style={{ animationDelay: `${String(300 + i * 220)}ms` }}>
              <circle cx={x} cy={y} r="9" fill="#ff7a2e" opacity="0.18" />
              <circle cx={x} cy={y} r="3.5" fill="#ffd2a8" />
            </g>
          ))}
        </svg>
        {STEPS.map(([title, body], i) => {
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
      <ol className="mt-4 space-y-7 md:hidden">
        {STEPS.map(([title, body], i) => (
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

      <div className="mt-12 flex flex-col items-center gap-4">
        <Link prefetch={false} href="/app/keep" className="lp-pill">
          Keep in Zcash
        </Link>
        <p className="lp-sub max-w-md text-center text-[0.8rem] leading-relaxed">
          Need it back on BNB Chain? Send ZEC from NoirWallet, and it lands as a private balance in
          the pool that you can withdraw to any address.{" "}
          <Link
            prefetch={false}
            href="/app/keep?dir=in"
            className="underline underline-offset-2 hover:text-white"
          >
            Bring it back
          </Link>
        </p>
      </div>
    </div>
  );
}
