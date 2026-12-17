"use client";

import Link from "next/link";
import { RequireUnlock } from "@/components/app/unlock";
import { Card, PageHead } from "@/components/app/ui";
import { StepBadge } from "@/components/app/timeline";
import { ago, fmtBnb } from "@/lib/format";
import { useSession } from "@/lib/session";

export default function ActivityPage() {
  return (
    <>
      <PageHead
        eyebrow="Activity"
        title="Every transfer on this device"
        lead="Records live only in this browser's encrypted vault. Underpass has no server and keeps no history of you."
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
        <div className="mt-5 flex gap-3">
          <Link href="/app/bridge-out" className="btn btn-primary">
            Bridge out
          </Link>
          <Link href="/app/bridge-in" className="btn btn-ghost">
            Bridge in
          </Link>
        </div>
      </Card>
    );
  }
  return (
    <Card className="p-0 sm:p-0">
      <ul className="divide-y divide-line">
        {s.transfers.map((t) => (
          <li key={t.id}>
            <Link
              href={`/app/transfer?id=${t.id}`}
              className="grid grid-cols-[auto_1fr_auto] items-center gap-4 px-6 py-5 hover:bg-fg/[0.03]"
            >
              <span
                className={`grid size-10 place-items-center rounded-full border font-mono text-xs ${t.direction === "out" ? "border-shield/60 text-shield-light" : "border-public/70 text-public-light"}`}
              >
                {t.direction === "out" ? "OUT" : "IN"}
              </span>
              <span className="min-w-0">
                <span className="block font-display tracking-tight">
                  {t.direction === "out" ? "BNB → shielded ZEC" : "ZEC → pool note"}
                </span>
                <span className="block text-sm text-dim">
                  {fmtBnb(t.direction === "out" ? t.facts.amountIn : t.facts.noteValue)} ·{" "}
                  {ago(t.createdAt)}
                  {s.live[t.id]?.detail ? ` · ${s.live[t.id]?.detail ?? ""}` : ""}
                </span>
              </span>
              <StepBadge t={t} />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
