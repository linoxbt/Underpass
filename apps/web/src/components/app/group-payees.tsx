"use client";

import type { InTransfer } from "@underpass/core";
import { ExtLink } from "@/components/app/ui";
import { bscTx, fmtBnb, fmtZec, short } from "@/lib/format";

/** Who a group payment pays, and how far each payment has got. */
export function GroupPayees({ t }: { t: InTransfer }) {
  const group = t.facts.group ?? [];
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
                <span className="text-faint">paid by someone else</span>
              ) : p.status === "sent" ? (
                <span className="text-dim">sending</span>
              ) : (
                <span className="text-faint">waiting</span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {t.facts.groupRest?.status === "paid" && (
        <p className="mt-2 text-xs text-dim">
          {fmtZec(t.facts.groupRest.amount, 8)} left over went back to your shielded address.
        </p>
      )}
      <p className="mt-2 text-xs text-faint">
        Paid from NEAR&apos;s private shard.
        {group.some((p) => p.invoice) ? " Each invoice lands in its owner's pool account." : ""}
      </p>
    </div>
  );
}
