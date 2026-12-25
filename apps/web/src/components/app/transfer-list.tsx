"use client";

import type { Transfer } from "@underpass/core";
import Link from "next/link";
import { StepBadge } from "@/components/app/timeline";
import { ago, fmtBnb, fmtOutIn, fmtZec, inTitle } from "@/lib/format";
import { useSession } from "@/lib/session";
import { groupAttention, listed } from "@/lib/split-view";

/** A short badge for what a transfer is: Keep, Spend (pay people), Pocket, a pay link, or Bring back. */
function badge(t: Transfer): { label: string; shielded: boolean } {
  if (t.direction === "out") return { label: "KEEP", shielded: true };
  if (t.facts.group) return { label: "PAY", shielded: true };
  if (t.facts.pocket) return { label: "HOLD", shielded: true };
  if (t.facts.payLink) return { label: "LINK", shielded: false };
  return { label: "BACK", shielded: false };
}

/** Transfers that wait for the user first, then the ones still moving, then the finished. */
export function byAttention(all: readonly Transfer[]): Transfer[] {
  const rank = { action: 0, moving: 1, done: 2 } as const;
  return listed(all).sort((a, b) => rank[groupAttention(a, all)] - rank[groupAttention(b, all)]);
}

/** One row per transfer: what it is, how much, and where it is now. Each opens its own page. */
export function TransferRows({ list }: { list: readonly Transfer[] }) {
  const s = useSession();
  return (
    <ul className="divide-y divide-line">
      {list.map((t) => {
        const b = badge(t);
        return (
          <li key={t.id}>
            <Link
              prefetch={false}
              href={`/app/transfer?id=${t.id}`}
              className="grid grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-5 transition hover:bg-soft sm:px-6"
            >
              <span
                className={`grid size-10 place-items-center rounded-xl border num text-[0.6rem] ${b.shielded ? "border-accent-line bg-accent-wash text-accent-ink" : "border-line bg-soft text-dim"}`}
              >
                {b.label}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">
                  {t.facts.splitIndex
                    ? `Part ${String(t.facts.splitIndex)}/${String(t.facts.splitCount ?? t.facts.splitIndex)}`
                    : t.direction === "out"
                      ? `${t.facts.payToken === "USDT" ? "USDT" : "BNB"} → ZEC`
                      : t.facts.pocket || t.facts.group || t.facts.payLink || t.facts.deliverTo
                        ? inTitle(t.facts)
                        : "ZEC → BNB"}
                </span>
                <span className="num mt-0.5 block truncate text-xs text-dim">
                  {t.direction === "out"
                    ? fmtOutIn(t.facts)
                    : t.facts.pocket || t.facts.group
                      ? fmtZec(t.facts.amountIn)
                      : fmtBnb(t.facts.noteValue)}{" "}
                  · {ago(t.createdAt)}
                  {s.live[t.id]?.detail ? ` · ${s.live[t.id]?.detail ?? ""}` : ""}
                </span>
              </span>
              <StepBadge t={t} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
