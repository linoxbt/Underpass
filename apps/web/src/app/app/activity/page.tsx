"use client";

import type { Transfer } from "@underpass/core";
import Link from "next/link";
import { RequireUnlock, UnlockInline } from "@/components/app/unlock";
import { Card, PageHead } from "@/components/app/ui";
import { StepBadge } from "@/components/app/timeline";
import { groupAttention, listed } from "@/lib/split-view";
import { ago, fmtBnb, fmtOutIn, fmtZec, inTitle } from "@/lib/format";
import { useSession } from "@/lib/session";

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
    <RequireUnlock needsBridge={false} title="Activity">
      <PageHead
        title="Activity"
        about="activity"
        aside={
          <Link prefetch={false} href="/app/exit" className="link-accent text-sm">
            Withdraw
          </Link>
        }
      />
      <ActivityList />
    </RequireUnlock>
  );
}

function ActivityList() {
  const s = useSession();
  if (s.transfers.length === 0) {
    return (
      <Card>
        <p className="text-dim">None</p>
        <Link prefetch={false} href="/app/keep" className="btn btn-primary mt-5">
          Keep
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
    <>
      {list.some((t) => s.live[t.id]?.sign) && (
        <div className="mb-5">
          <UnlockInline label="Sign" primary />
        </div>
      )}
      <section className="card overflow-hidden">
        <ul className="divide-y divide-line">
          {list.map((t) => {
            const b = badge(t);
            return (
              <li key={t.id}>
                <Link
                  prefetch={false}
                  href={`/app/transfer?id=${t.id}`}
                  className="grid grid-cols-[auto_1fr_auto] items-center gap-4 px-6 py-5 transition hover:bg-soft"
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
      </section>
    </>
  );
}
