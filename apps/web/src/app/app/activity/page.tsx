"use client";

import type { Transfer } from "@underpass/core";
import Link from "next/link";
import { RequireUnlock } from "@/components/app/unlock";
import { Card, PageHead } from "@/components/app/ui";
import { StepBadge } from "@/components/app/timeline";
import { groupAttention, listed } from "@/lib/split-view";
import { ago, fmtBnb, fmtOutIn, fmtZec, inTitle } from "@/lib/format";
import { useSession } from "@/lib/session";
import { Roll } from "@/components/landing/roll";

/** A short badge for what a transfer is: Keep, Spend (pay people), Pocket, a pay link, or Bring back. */
function badge(t: Transfer): { label: string; shielded: boolean } {
  if (t.direction === "out") return { label: "KEEP", shielded: true };
  if (t.facts.group) return { label: "PAY", shielded: true };
  if (t.facts.pocket) return { label: "HOLD", shielded: true };
  if (t.facts.payLink) return { label: "LINK", shielded: false };
  return { label: "BACK", shielded: false };
}

export default function ActivityPage() {
  return (
    <>
      <PageHead
        title="Activity"
        aside={
          <Link prefetch={false} href="/app/exit" className="text-sm text-faint hover:text-dim">
            Withdraw →
          </Link>
        }
      />
      <RequireUnlock needsBridge={false}>
        <ActivityList />
      </RequireUnlock>
    </>
  );
}

function ActivityList() {
  const s = useSession();
  if (s.transfers.length === 0) {
    return (
      <Card className="max-w-xl">
        <p className="text-dim">No transfers yet.</p>
        <Link prefetch={false} href="/app/keep" className="btn btn-primary mt-5">
          <Roll>Keep</Roll>
        </Link>
      </Card>
    );
  }
  // Transfers that wait for the user first, then the ones still moving, then the finished.
  const rank = { action: 0, moving: 1, done: 2 } as const;
  const list = listed(s.transfers).sort(
    (a, b) => rank[groupAttention(a, s.transfers)] - rank[groupAttention(b, s.transfers)],
  );
  return (
    <Card className="p-0 sm:p-0">
      <ul className="divide-y divide-line">
        {list.map((t) => {
          const b = badge(t);
          return (
            <li key={t.id}>
              <Link
                prefetch={false}
                href={`/app/transfer?id=${t.id}`}
                className="grid grid-cols-[auto_1fr_auto] items-center gap-4 px-6 py-5 hover:bg-fg/[0.03]"
              >
                <span
                  className={`grid size-10 place-items-center rounded-full border font-mono text-[0.6rem] ${b.shielded ? "border-shield/60 text-shield-light" : "border-public/70 text-public-light"}`}
                >
                  {b.label}
                </span>
                <span className="min-w-0">
                  <span className="block font-display tracking-tight">
                    {t.facts.splitIndex
                      ? `Part ${String(t.facts.splitIndex)} of ${String(t.facts.splitCount ?? t.facts.splitIndex)} → shielded ZEC`
                      : t.direction === "out"
                        ? `${t.facts.payToken === "USDT" ? "USDT" : "BNB"} → shielded ZEC${t.facts.splitParts ? `, in ${String(t.facts.splitParts)} parts` : ""}`
                        : t.facts.pocket || t.facts.group || t.facts.payLink || t.facts.deliverTo
                          ? inTitle(t.facts)
                          : "ZEC → private balance"}
                  </span>
                  <span className="block text-sm text-dim">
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
    </Card>
  );
}
