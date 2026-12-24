"use client";

import { GROUP_GAP, type InTransfer, type Transfer } from "@underpass/core";
import { useState } from "react";
import { ErrorNotice, ExtLink } from "@/components/app/ui";
import { canCancelPayment, cancelPayment, payRestNow } from "@/lib/flows/group";
import { between, bscTx, fmtBnb, fmtZec, short } from "@/lib/format";
import type { Vault } from "@/lib/vault";

/**
 * Who a group payment pays, and how far each payment has got. A person nothing was signed for
 * yet can be skipped, so one payment 1Click won't make doesn't hold up the rest.
 */
export function GroupPayees({
  t,
  vault,
  onChange,
}: {
  t: InTransfer;
  vault: Vault;
  onChange: (t: Transfer) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const live = t.step === "paying_group" || t.resumeStep === "paying_group";
  const change = (next: Promise<Transfer>) => {
    setBusy(true);
    setErr(null);
    next
      .then(onChange)
      .catch((e: unknown) => setErr(e))
      .finally(() => setBusy(false));
  };
  const group = t.facts.group ?? [];
  const spreading = live && t.facts.groupSpread && group.some((p) => p.status === "pending");
  const usdt = t.facts.groupToken === "USDT";
  const amount = (wei: string) =>
    usdt
      ? `${(Number(BigInt(wei) / 10n ** 12n) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 6 })} USDT`
      : fmtBnb(wei, 6);
  return (
    <div className="mt-4">
      <p className="eyebrow mb-2">
        Paying {String(group.length)} {group.length === 1 ? "person" : "people"}
      </p>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {group.map((p, i) => (
          <li key={p.to} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span className="font-mono text-dim" title={p.to}>
              {String(i + 1)}. {p.invoice ? "Invoice " : ""}
              {short(p.to)}
            </span>
            <span className="font-mono">{amount(p.amount)}</span>
            <span className="text-xs">
              {p.status === "paid" ? (
                p.payoutTx ? (
                  <ExtLink href={bscTx(p.payoutTx)}>paid</ExtLink>
                ) : (
                  <span className="text-shield-light">paid</span>
                )
              ) : p.status === "skipped" ? (
                <span className="text-faint">
                  {p.cancelled ? "skipped" : "paid by someone else"}
                </span>
              ) : p.status === "sent" ? (
                <span className="text-dim">sending</span>
              ) : (
                <span className="text-faint">waiting</span>
              )}
              {live && canCancelPayment(p) && (
                <button
                  type="button"
                  className="ml-3 text-faint underline-offset-4 hover:text-fg hover:underline"
                  disabled={busy}
                  onClick={() => change(cancelPayment({ vault }, t.id, i))}
                >
                  Skip
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {spreading && (
        <p className="mt-2 text-xs text-dim">
          Each person waits a random{" "}
          {between(GROUP_GAP.minMs / 1000, GROUP_GAP.maxMs / 1000, " to ")}, so the payments
          don&apos;t go out as a batch.{" "}
          <button
            type="button"
            className="underline underline-offset-4 hover:text-fg"
            disabled={busy}
            onClick={() => change(payRestNow({ vault }, t.id))}
          >
            Pay the rest now
          </button>
        </p>
      )}
      {t.facts.groupRest?.status === "paid" && (
        <p className="mt-2 text-xs text-dim">
          {fmtZec(t.facts.groupRest.amount, 8)} left over went back to your shielded address.
        </p>
      )}
      {err !== null && (
        <div className="mt-2">
          <ErrorNotice error={err} />
        </div>
      )}
      <p className="mt-2 text-xs text-faint">
        Paid from NEAR&apos;s private shard.
        {group.some((p) => p.invoice) ? " Each invoice lands in its owner's pool account." : ""}
      </p>
    </div>
  );
}
