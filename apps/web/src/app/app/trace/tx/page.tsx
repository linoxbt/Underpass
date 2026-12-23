"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ChainTag, explorerName, explorerUrl, num, txHref } from "@/components/app/trail";
import { Notice } from "@/components/app/ui";
import { TRAIL, TRAIL_TXS } from "@/lib/trail";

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
      <Notice>
        No such transaction.{" "}
        <Link className="underline" href="/app/trace#transactions">
          All transactions
        </Link>
      </Notice>
    );
  }
  const run = TRAIL.find((r) => r.txs.some((x) => x.n === t.n));
  const prev = TRAIL_TXS.find((x) => x.n === t.n - 1);
  const next = TRAIL_TXS.find((x) => x.n === t.n + 1);
  return (
    <article className="max-w-2xl">
      <Link href="/app/trace#transactions" className="font-mono text-xs text-faint hover:text-dim">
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

      <div className="mt-6 rounded-2xl border border-line p-4">
        <p className="font-mono text-xs break-all text-dim">{t.hash}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={explorerUrl(t)} target="_blank" rel="noreferrer" className="btn btn-primary">
            Open in {explorerName(t.chain)} ↗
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
            {copied ? "Copied" : "Copy hash"}
          </button>
        </div>
      </div>

      <section className="mt-8 grid gap-6 text-sm leading-relaxed">
        <div>
          <h2 className="eyebrow">What it is</h2>
          <p className="mt-2 text-dim">{t.about}</p>
        </div>
        {t.proves && (
          <div>
            <h2 className="eyebrow">What it shows</h2>
            <p className="mt-2 text-dim">{t.proves}</p>
          </div>
        )}
        <div>
          <h2 className="eyebrow">Part of</h2>
          <p className="mt-2 text-dim">{run?.title}</p>
          <p className="mt-1">
            <a
              href={REPO + t.record}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-xs text-faint underline underline-offset-4 hover:text-dim"
            >
              {t.record} ↗
            </a>
          </p>
        </div>
      </section>

      <nav className="mt-10 flex justify-between border-t border-line pt-4 font-mono text-xs">
        {prev ? (
          <Link href={txHref(prev.n)} className="text-faint hover:text-dim">
            ← {num(prev.n)}
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link href={txHref(next.n)} className="text-faint hover:text-dim">
            {num(next.n)} →
          </Link>
        )}
      </nav>
    </article>
  );
}
