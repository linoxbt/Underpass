"use client";

import { isTerminal, type Transfer, privacyReceipt } from "@underpass/core";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { RequireUnlock } from "@/components/app/unlock";
import { Card, ExtLink, Notice, PageHead, Row } from "@/components/app/ui";
import { StepBadge, Timeline } from "@/components/app/timeline";
import { TransferActions as Actions } from "@/components/app/transfer-actions";
import { evidenceMarkdown, evidenceRows } from "@/lib/evidence";
import { fmtBnb, fmtZec, short, fmtOutIn, fmtNoteUnits, inTitle } from "@/lib/format";
import { useSession } from "@/lib/session";

export default function TransferPage() {
  return (
    <RequireUnlock needsBridge={false} title="Transfer">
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
      <>
        <PageHead title="Transfer" />
        <Notice>
          Not found in this browser.{" "}
          <Link prefetch={false} className="underline" href="/app/activity">
            Activity
          </Link>
        </Notice>
      </>
    );
  }
  const out = t.direction === "out";
  return (
    <>
      <PageHead
        title={out ? `${fmtOutIn(t.facts)} → ZEC` : inTitle(t.facts)}
        aside={<StepBadge t={t} />}
      />
      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <Card>
          <Timeline t={t} detail={s.live[t.id]?.detail} />
          <Actions t={t} />
          {!isTerminal(t) && (
            <div className="mt-6">
              <Link
                prefetch={false}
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
          <Evidence t={t} />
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

function Evidence({ t }: { t: Transfer }) {
  const rows = evidenceRows(t);
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  if (rows.length === 0) return null;
  const copy = () => {
    setAsking(false);
    void navigator.clipboard?.writeText(evidenceMarkdown(t)).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  // Closed by default: open, it shows the deposit next to the payout, which is the link the
  // bridge exists to hide, to anyone looking at the screen.
  return (
    <Card>
      <details className="group">
        <summary className="eyebrow flex cursor-pointer list-none items-center justify-between">
          On-chain proof
          <span className="text-faint group-open:hidden">Show</span>
          <span className="hidden text-faint group-open:inline">Hide</span>
        </summary>
        <p className="mt-2 text-xs text-ember-light">
          These links tie your deposit to your payout. Don&apos;t share or screenshot them.
        </p>
        <div className="mt-2">
          {rows.map((r) => (
            <Row
              key={r.step}
              k={
                <>
                  {r.step} <span className="text-faint">· {r.chain}</span>
                </>
              }
              v={r.url ? <ExtLink href={r.url}>{short(r.ref)}</ExtLink> : short(r.ref)}
            />
          ))}
        </div>
        {asking ? (
          <div role="alertdialog" aria-label="Copy the proof table" className="mt-3 text-sm">
            <p className="text-dim">
              Anyone you give this table can see which deposit paid which payout.
            </p>
            <div className="mt-2 flex gap-4">
              <button
                type="button"
                className="text-ember-light underline-offset-4 hover:underline"
                onClick={copy}
              >
                Copy anyway
              </button>
              <button
                type="button"
                className="text-faint hover:text-fg"
                onClick={() => setAsking(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="mt-3 text-xs text-faint underline-offset-4 hover:underline"
            onClick={() => setAsking(true)}
          >
            {copied ? "Copied" : "Copy as table"}
          </button>
        )}
      </details>
    </Card>
  );
}

function Facts({ t }: { t: Transfer }) {
  const f = t.facts;
  return (
    <Card>
      <p className="eyebrow mb-2">Details</p>
      {f.amountOut && (
        <Row
          k={t.direction === "out" ? "Quoted ZEC" : "Quoted BNB"}
          v={t.direction === "out" ? fmtZec(f.amountOut) : fmtBnb(f.amountOut)}
        />
      )}
      {f.holdAccount && <Row k="Private account" v={short(f.holdAccount)} />}
      {f.holdAmount && <Row k="Held" v={fmtZec(f.holdAmount)} />}
      {f.payoutAt !== undefined && (f.payoutParts?.length ?? (f.zcashTx ? 0 : 1)) > 0 && (
        <Row
          k={f.payoutParts ? "Next part from" : "Payout from"}
          v={new Date(f.payoutAt).toLocaleString()}
        />
      )}
      {(f.payoutParts || f.payoutsDone) && (
        <Row
          k="Paid in parts"
          v={`${String(f.payoutsDone?.length ?? 0)} of ${String((f.payoutsDone?.length ?? 0) + (f.payoutParts?.length ?? 0))}`}
        />
      )}
      {f.payoutIntentHash && <Row k="Payout intent" v={short(f.payoutIntentHash)} />}
      {f.zcashRecipient && <Row k="Zcash recipient" v={short(f.zcashRecipient, 8, 6)} />}
      {!f.exitTx && f.exitedAt !== undefined && (
        <Row k="Withdrawn" v={`done, to ${short(f.exitRecipient)}`} />
      )}
      {f.relayerFee && <Row k="Relayer fee" v={fmtNoteUnits(f, f.relayerFee)} />}
      <Row k="Started" v={new Date(t.createdAt).toLocaleString()} />
      {!isTerminal(t) && (
        <p className="mt-3 text-xs text-faint">Saved. Runs while Underpass is open.</p>
      )}
    </Card>
  );
}
