import Link from "next/link";
import { bscTx, zecTx } from "@/lib/format";
import { TRAIL, TRAIL_TXS, type Chain, type TrailTx } from "@/lib/trail";

const CHAIN_NAME: Record<Chain, string> = {
  bnb: "BNB Chain",
  zec: "Zcash",
  near: "NEAR",
};

const EXPLORER_NAME: Record<Chain, string> = {
  bnb: "BscScan",
  zec: "Zcash explorer",
  near: "NearBlocks",
};

const DOT: Record<Chain, string> = {
  bnb: "bg-fg",
  zec: "bg-[#F4B728]",
  near: "bg-[#00EC97]",
};

export const explorerUrl = (t: Pick<TrailTx, "chain" | "hash">) =>
  t.chain === "bnb"
    ? bscTx(t.hash)
    : t.chain === "zec"
      ? zecTx(t.hash)
      : `https://nearblocks.io/txns/${t.hash}`;

export const explorerName = (c: Chain) => EXPLORER_NAME[c];

export const num = (n: number) => String(n).padStart(2, "0");

export const txHref = (n: number) => `/app/trace/tx?n=${String(n)}`;

const shortHash = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;

const time = (iso: string | null) =>
  iso ? `${iso.slice(5, 10).replace("-", "/")} ${iso.slice(11, 16)}` : "";

export function ChainTag({ chain }: { chain: Chain }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[0.75rem] font-medium text-faint">
      <span aria-hidden className={`size-1.5 rounded-full ${DOT[chain]}`} />
      {CHAIN_NAME[chain]}
    </span>
  );
}

/** Every public transaction, numbered; the number opens its page, the hash its explorer. */
export function TrailList() {
  return (
    <section id="transactions" className="mt-16 scroll-mt-24">
      {/* The README's older links point here. */}
      <span id="live-runs" />
      <div className="flex items-baseline justify-between gap-3 border-b border-line pb-5">
        <div>
          <h2 className="h-section">Transactions</h2>
          <p className="mt-2 text-[15px] text-dim">Public steps of real transfers, one by one.</p>
        </div>
        <span className="font-mono text-xs text-faint">{TRAIL_TXS.length}</span>
      </div>
      <ol data-testid="transactions" className="gap-x-5 lg:columns-2">
        {TRAIL.map((run) => (
          <li key={run.title} className="break-inside-avoid">
            <p className="pt-8 pb-3 text-sm font-medium">{run.title}</p>
            <ol className="card divide-y divide-line overflow-hidden">
              {run.txs.map((t) => (
                <li
                  key={t.n}
                  className="group grid grid-cols-[2.25rem_1fr_auto] items-center gap-x-3 px-4 py-3 transition hover:bg-soft sm:px-5"
                >
                  <Link
                    prefetch={false}
                    href={txHref(t.n)}
                    className="font-mono text-sm text-faint group-hover:text-accent-ink"
                    aria-label={`Transaction ${num(t.n)}: ${t.label}`}
                  >
                    {num(t.n)}
                  </Link>
                  <Link prefetch={false} href={txHref(t.n)} className="min-w-0">
                    <span className="block truncate text-sm group-hover:text-fg">{t.label}</span>
                    <span className="flex items-center gap-3">
                      <ChainTag chain={t.chain} />
                      <span className="font-mono text-[0.68rem] text-faint">{time(t.at)}</span>
                    </span>
                  </Link>
                  <a
                    href={explorerUrl(t)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-xs text-dim underline decoration-line underline-offset-4 hover:text-fg"
                    title={`Open in ${EXPLORER_NAME[t.chain]}`}
                  >
                    {shortHash(t.hash)} ↗
                  </a>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </section>
  );
}
