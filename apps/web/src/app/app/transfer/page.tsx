"use client";

import { isTerminal, type Transfer, privacyReceipt } from "@underpass/core";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { RequireUnlock } from "@/components/app/unlock";
import { Card, ExtLink, Notice, PageHead, Row } from "@/components/app/ui";
import { StepBadge, Timeline } from "@/components/app/timeline";
import { TransferActions as Actions } from "@/components/app/transfer-actions";
import { bscAddress, bscTx, fmtBnb, fmtZec, short, zecTx } from "@/lib/format";
import { useSession } from "@/lib/session";

export default function TransferPage() {
  return (
    <RequireUnlock needsBridge={false}>
      <Suspense>
        <TransferView />
      </Suspense>
    </RequireUnlock>
  );
}

function TransferView() {
  const id = useSearchParams().get("id");
  const s = useSession();
  const t = s.transfers.find((x) => x.id === id);
  if (!t) {
    return (
      <Notice>
        Not found in this browser.{" "}
        <Link className="underline" href="/app/activity">
          Activity
        </Link>
      </Notice>
    );
  }
  const out = t.direction === "out";
  return (
    <>
      <PageHead
        title={out ? `${fmtBnb(t.facts.amountIn)} → ZEC` : `ZEC → ${fmtBnb(t.facts.noteValue)}`}
        aside={<StepBadge t={t} />}
      />
      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <Card>
          <Timeline t={t} detail={s.live[t.id]?.detail} />
          <Actions t={t} />
          {!isTerminal(t) && (
            <div className="mt-6">
              <Link
                href="/app/settings"
                className="text-sm text-ember-light underline-offset-4 hover:underline"
              >
                Back up this browser&apos;s keys →
              </Link>
            </div>
          )}
        </Card>
        <div className="flex flex-col gap-6">
          <Receipt t={t} />
          <Facts t={t} />
        </div>
      </div>
    </>
  );
}

/** What an outside observer sees for this transfer, and what each event pairs with. */
function Receipt({ t }: { t: Transfer }) {
  const out = t.direction === "out";
  const r = privacyReceipt(t);
  return (
    <Card className="relative overflow-hidden">
      <div
        aria-hidden
        className={`absolute inset-0 -z-10 ${out ? "glow-shield" : "glow-public"} opacity-50`}
      />
      <div className="flex items-baseline justify-between">
        <p className="eyebrow">Privacy receipt</p>
        <p className="eyebrow text-faint">pairs with</p>
      </div>
      <div className="mt-2">
        {r.rows.map((row) => (
          <Row
            key={row.event}
            k={row.event}
            v={row.weak ? <span className="text-ember-light">{row.pairsWith}</span> : row.pairsWith}
            mono={false}
          />
        ))}
      </div>
      <p className={`mt-4 text-sm ${r.weak ? "text-ember-light" : "text-shield-light"}`}>
        {r.summary}
      </p>
    </Card>
  );
}

function Facts({ t }: { t: Transfer }) {
  const f = t.facts;
  const link = (href: string, v: string) => <ExtLink href={href}>{short(v)}</ExtLink>;
  return (
    <Card>
      <p className="eyebrow mb-2">Details</p>
      {f.depositTx && <Row k="Pool deposit" v={link(bscTx(f.depositTx), f.depositTx)} />}
      {f.oneTimeBscAddress && (
        <Row k="One-time address" v={link(bscAddress(f.oneTimeBscAddress), f.oneTimeBscAddress)} />
      )}
      {f.withdrawTx && <Row k="Relayed withdrawal" v={link(bscTx(f.withdrawTx), f.withdrawTx)} />}
      {f.forwardTx && <Row k="Swap deposit" v={link(bscTx(f.forwardTx), f.forwardTx)} />}
      {f.oneClickDepositAddress && (
        <Row k="1Click deposit address" v={short(f.oneClickDepositAddress)} />
      )}
      {f.amountOut && (
        <Row
          k={t.direction === "out" ? "Quoted ZEC" : "Quoted BNB"}
          v={t.direction === "out" ? fmtZec(f.amountOut) : fmtBnb(f.amountOut)}
        />
      )}
      {f.holdAccount && <Row k="Private account" v={short(f.holdAccount)} />}
      {f.holdAmount && <Row k="Held" v={fmtZec(f.holdAmount)} />}
      {f.payoutAt !== undefined && !f.zcashTx && (
        <Row k="Payout from" v={new Date(f.payoutAt).toLocaleString()} />
      )}
      {f.payoutIntentHash && <Row k="Payout intent" v={short(f.payoutIntentHash)} />}
      {f.zcashRecipient && <Row k="Zcash recipient" v={short(f.zcashRecipient, 8, 6)} />}
      {f.zcashTx && <Row k="Zcash transaction" v={link(zecTx(f.zcashTx), f.zcashTx)} />}
      {f.exitTx && <Row k="Private exit" v={link(bscTx(f.exitTx), f.exitTx)} />}
      {!f.exitTx && f.exitedAt !== undefined && (
        <Row k="Private exit" v={`done, to ${short(f.exitRecipient)}`} />
      )}
      {f.relayerFee && <Row k="Relayer fee" v={fmtBnb(f.relayerFee)} />}
      {f.ragequitTx && <Row k="Ragequit" v={link(bscTx(f.ragequitTx), f.ragequitTx)} />}
      {f.sweepTx && <Row k="Recovery" v={link(bscTx(f.sweepTx), f.sweepTx)} />}
      <Row k="Started" v={new Date(t.createdAt).toLocaleString()} />
      {!isTerminal(t) && <p className="mt-3 text-xs text-faint">Keep this tab open.</p>}
    </Card>
  );
}
