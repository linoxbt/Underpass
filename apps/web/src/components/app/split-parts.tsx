"use client";

import type { Transfer } from "@underpass/core";
import Link from "next/link";
import { useEffect, useState } from "react";
import { StepBadge } from "@/components/app/timeline";
import { duration, fmtBnb, short } from "@/lib/format";
import { useSession } from "@/lib/session";
import { splitProgress } from "@/lib/split-view";

/** A split bridge out's parts: those made so far, then those still to leave. */
export function SplitParts({ t }: { t: Transfer }) {
  const s = useSession();
  const { parts, delivered, planned } = splitProgress(t, s.transfers);
  const waiting = t.step === "splitting" ? (t.facts.splitPlan ?? []) : [];
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="space-y-3">
      <p className="text-sm text-dim">
        {delivered} of {planned} parts delivered
      </p>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {parts.map((p) => (
          <li key={p.id}>
            <Link
              prefetch={false}
              href={`/app/transfer?id=${p.id}`}
              className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-fg/[0.03]"
            >
              <span className="min-w-0 text-sm">
                <span className="block">
                  Part {p.facts.splitIndex} · {fmtBnb(p.facts.splitAmount ?? p.facts.noteValue)}
                </span>
                <span className="block truncate font-mono text-xs text-faint">
                  {short(p.facts.zcashRecipient ?? "")}
                </span>
              </span>
              <StepBadge t={p} />
            </Link>
          </li>
        ))}
        {waiting.map((w, i) => (
          <li
            key={`next-${String(i)}`}
            className="flex items-center justify-between gap-3 px-4 py-3"
          >
            <span className="min-w-0 text-sm text-dim">
              <span className="block">Part {parts.length + i + 1}</span>
              <span className="block truncate font-mono text-xs text-faint">{short(w.to)}</span>
            </span>
            <span className="font-mono text-[0.68rem] tracking-wider text-faint uppercase">
              {w.at > now ? `in ~${duration((w.at - now) / 1000)}` : "next"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
