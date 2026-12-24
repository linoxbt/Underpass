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
  bnb: "bg-[#F0B90B]",
  zec: "bg-shield-light",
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
    <span className="inline-flex items-center gap-1.5 font-mono text-[0.68rem] tracking-wider text-faint uppercase">
      <span aria-hidden className={`size-1.5 rounded-full ${DOT[chain]}`} />
      {CHAIN_NAME[chain]}
    </span>
  );
}

/** Every public transaction, numbered; the number opens its page, the hash its explorer. */
export function TrailList() {
  return (
    <section id="transactions" className="mt-10 scroll-mt-24">
      {/* The README's older links point here. */}
      <span id="live-runs" />
      <div className="flex items-baseline justify-between gap-3 border-b border-line pb-3">
        <h2 className="font-display text-xl tracking-tight">Transactions</h2>
        <span className="font-mono text-xs text-faint">{TRAIL_TXS.length}, all public</span>
      </div>
      <ol data-testid="transactions">
        {TRAIL.map((run) => (
          <li key={run.title}>
            <p className="pt-6 pb-2 font-mono text-[0.7rem] tracking-wider text-faint uppercase">
              {run.title}
            </p>
            <ol className="divide-y divide-line/60 border-y border-line/60">
              {run.txs.map((t) => (
                <li
                  key={t.n}
                  className="group grid grid-cols-[2.25rem_1fr_auto] items-center gap-x-3 py-2.5"
                >
                  <Link
                    prefetch={false}
                    href={txHref(t.n)}
                    className="font-mono text-sm text-faint group-hover:text-ember-light"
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
