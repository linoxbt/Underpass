"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ChainTag, explorerName, explorerUrl, num, txHref } from "@/components/app/trail";
import { TxCheck } from "@/components/app/tx-check";
import { Notice, PageHead } from "@/components/app/ui";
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
      <>
        <PageHead title="Transaction" about="transaction" />
        <Notice>
          Not found.{" "}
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
    <article>
      <Link prefetch={false} href="/app/trace#transactions" className="link-accent text-sm">
        ← All
      </Link>

      <p className="num mt-8 text-sm text-faint">{num(t.n)}</p>
      <h1 className="h-display mt-2 text-4xl">{t.label}</h1>
      <p className="mt-3 flex flex-wrap items-center gap-4">
        <ChainTag chain={t.chain} />
        {t.at && (
          <span className="font-mono text-xs text-faint">
            {t.at.slice(0, 10)} · {t.at.slice(11, 19)} UTC
          </span>
        )}
      </p>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        {t.facts.length > 0 && (
          <dl className="card grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 p-5 text-sm sm:p-6">
            {t.facts.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-faint">{k}</dt>
                <dd className="font-mono text-xs leading-5 break-all text-fg">{v}</dd>
              </div>
            ))}
          </dl>
        )}

        <div>
          <div className="h-full rounded-2xl border border-accent-line bg-accent-wash p-5 sm:p-6">
            <h2 className="eyebrow">Hidden</h2>
            <ul className="mt-2 grid gap-1.5 text-sm leading-relaxed text-dim">
              {t.hidden.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        </div>

        <div>
          <TxCheck tx={t} />
        </div>

        <div className="card p-5 sm:p-6">
          <p className="font-mono text-xs break-all text-dim">{t.hash}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={explorerUrl(t)} target="_blank" rel="noreferrer" className="btn btn-primary">
              {`${explorerName(t.chain)} ↗`}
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
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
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
