"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ChainTag, explorerName, explorerUrl, num, txHref } from "@/components/app/trail";
import { TxCheck } from "@/components/app/tx-check";
import { Notice, PageHead } from "@/components/app/ui";
import { TRAIL, TRAIL_TXS } from "@/lib/trail";
import { Roll } from "@/components/landing/roll";

const REPO = "https://github.com/linoxbt/Underpass/blob/main/";

export default function TrailTxPage() {
  return (
    <Suspense>
      <TrailTxView />
    </Suspense>
  );
}

function TrailTxView() {
  const n = Number(useSearchParams().get("n"));
  const t = TRAIL_TXS.find((x) => x.n === n);
  const [copied, setCopied] = useState(false);
  if (!t) {
    return (
      <>
        <PageHead title="Transaction" />
        <Notice>
          No such transaction.{" "}
          <Link prefetch={false} className="underline" href="/app/trace#transactions">
            All transactions
          </Link>
        </Notice>
      </>
    );
  }
  const run = TRAIL.find((r) => r.txs.some((x) => x.n === t.n));
  const prev = TRAIL_TXS.find((x) => x.n === t.n - 1);
  const next = TRAIL_TXS.find((x) => x.n === t.n + 1);
  return (
    <article className="max-w-2xl">
      <Link
        prefetch={false}
        href="/app/trace#transactions"
        className="font-mono text-xs text-faint hover:text-dim"
      >
        ← All {TRAIL_TXS.length} transactions
      </Link>

      <p className="mt-8 font-mono text-5xl tracking-tight text-faint">{num(t.n)}</p>
      <h1 className="mt-2 font-display text-2xl tracking-tight">{t.label}</h1>
      <p className="mt-3 flex flex-wrap items-center gap-4">
        <ChainTag chain={t.chain} />
        {t.at && (
          <span className="font-mono text-xs text-faint">
            {t.at.slice(0, 10)} · {t.at.slice(11, 19)} UTC
          </span>
        )}
      </p>

      <p className="mt-4 text-sm leading-relaxed text-dim">{t.about}</p>

      {t.facts.length > 0 && (
        <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 border-t border-line pt-4 text-sm">
          {t.facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-faint">{k}</dt>
              <dd className="font-mono text-xs leading-5 break-all text-fg">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-line p-4">
          <h2 className="eyebrow">Anyone can see</h2>
          <ul className="mt-2 grid gap-1.5 text-sm leading-relaxed text-dim">
            {t.sees.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-ember/40 p-4">
          <h2 className="eyebrow">No one can see</h2>
          <ul className="mt-2 grid gap-1.5 text-sm leading-relaxed text-dim">
            {t.hidden.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-6">
        <TxCheck tx={t} />
      </div>

      <div className="mt-6 rounded-2xl border border-line p-4">
        <p className="font-mono text-xs break-all text-dim">{t.hash}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={explorerUrl(t)} target="_blank" rel="noreferrer" className="btn btn-primary">
            <Roll>{`Open in ${explorerName(t.chain)} ↗`}</Roll>
          </a>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() =>
              void navigator.clipboard?.writeText(t.hash).then(() => {
                setCopied(true);
              })
            }
          >
            <Roll>{copied ? "Copied" : "Copy hash"}</Roll>
          </button>
        </div>
      </div>

      <p className="mt-6 text-sm text-dim">
        {run?.title} ·{" "}
        <a
          href={REPO + t.record}
          target="_blank"
          rel="noreferrer"
          className="font-mono text-xs text-faint underline underline-offset-4 hover:text-dim"
        >
          record ↗
        </a>
      </p>

      <nav className="mt-10 flex justify-between border-t border-line pt-4 font-mono text-xs">
        {prev ? (
          <Link prefetch={false} href={txHref(prev.n)} className="text-faint hover:text-dim">
            ← {num(prev.n)}
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link prefetch={false} href={txHref(next.n)} className="text-faint hover:text-dim">
            {num(next.n)} →
          </Link>
        )}
      </nav>
    </article>
  );
}
