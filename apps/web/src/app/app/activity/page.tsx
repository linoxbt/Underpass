"use client";

import Link from "next/link";
import { byAttention, TransferRows } from "@/components/app/transfer-list";
import { RequireUnlock, UnlockInline } from "@/components/app/unlock";
import { Card, PageHead } from "@/components/app/ui";
import { useSession } from "@/lib/session";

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
  const list = byAttention(s.transfers);
  return (
    <>
      {list.some((t) => s.live[t.id]?.sign) && (
        <div className="mb-5">
          <UnlockInline label="Sign" primary />
        </div>
      )}
      <section className="card overflow-hidden">
        <TransferRows list={list} />
      </section>
    </>
  );
}
