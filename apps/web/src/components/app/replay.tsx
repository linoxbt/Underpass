"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { txHref } from "@/components/app/trail";
import { Card, SectionHead } from "@/components/app/ui";
import { loadPoolActivity, type PoolDeposit } from "@/lib/asp";
import { bscTx, fmtBnb } from "@/lib/format";
import { network } from "@/lib/network";
import { TRAIL, type TrailTx } from "@/lib/trail";
import { Roll } from "@/components/landing/roll";

/** The run the replay plays: the owner's own Keep in Zcash transfer, Dec 18–22. */
const RUN = TRAIL.find((r) => r.title.startsWith("Dec 18–22"));
const STEP_MS = 1300;

type Event =
  | { kind: "own"; at: number; tx: TrailTx }
  | { kind: "other"; at: number; dep: PoolDeposit; nth: number }
  | { kind: "mark"; at: number; text: string };

const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/** NEAR steps have no time in their records; they happened between the steps either side. */
function ownTimes(txs: TrailTx[]): { tx: TrailTx; at: number }[] {
  const out = txs.map((tx) => ({ tx, at: tx.at ? sec(tx.at) : NaN }));
  for (let i = 0; i < out.length; i++) {
    const cur = out[i];
    if (!cur || !Number.isNaN(cur.at)) continue;
    let j = i;
    while (j < out.length && Number.isNaN(out[j]?.at ?? NaN)) j++;
    const before = out[i - 1]?.at ?? 0;
    const after = out[j]?.at ?? before;
    for (let k = i; k < j; k++) {
      const e = out[k];
      if (e) e.at = before + Math.round(((after - before) * (k - i + 1)) / (j - i + 1));
    }
  }
  return out;
}

function since(s: number): string {
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d
    ? `${String(d)} d ${String(h)} h`
    : h
      ? `${String(h)} h ${String(m)} min`
      : `${String(m)} min`;
}

const clock = (s: number) =>
  new Date(s * 1000)
    .toUTCString()
    .replace(/^\w+, /, "")
    .replace(/:\d\d GMT$/, " UTC");

/**
 * The Dec 18–22 transfer replayed from its public records, with the other deposits that entered
 * the pool while it waited. No wallet: everything comes from the records and the ASP's snapshot.
 */
export function Replay() {
  const [others, setOthers] = useState<PoolDeposit[] | null>(null);
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const own = useMemo(() => (RUN ? ownTimes(RUN.txs) : []), []);
  const start = own[0]?.at ?? 0;
  const withdrawnAt = own[1]?.at ?? start;
  const end = own[own.length - 1]?.at ?? start;

  useEffect(() => {
    const pools = network.privacyPools;
    if (!pools || !RUN) return;
    const first = RUN.txs[0]?.hash.toLowerCase();
    loadPoolActivity().then(
      (a) =>
        setOthers(
          a.deposits.filter(
            (d) =>
              d.asset.toLowerCase() === pools.nativeAsset.toLowerCase() &&
              d.timestamp > start &&
              d.timestamp < withdrawnAt &&
              d.txHash.toLowerCase() !== first,
          ),
        ),
      () => setOthers([]),
    );
  }, [start, withdrawnAt]);

  const events = useMemo<Event[]>(() => {
    const ev: Event[] = own.map((o) => ({ kind: "own", at: o.at, tx: o.tx }));
    (others ?? []).forEach((dep, i) =>
      ev.push({ kind: "other", at: dep.timestamp, dep, nth: i + 1 }),
    );
    ev.push({ kind: "mark", at: start + 86_400, text: "24 hours since the deposit" });
    const fifth = (others ?? [])[4];
    if (fifth)
      ev.push({
        kind: "mark",
        at: fifth.timestamp + 1,
        text: "Fifth later deposit: the wait can open once 24 hours have passed",
      });
    return ev.sort((a, b) => a.at - b.at);
  }, [own, others, start]);

  // Playing stops by itself at the last step: `running` is false there, with no state to reset.
  const running = playing && shown < events.length;
  useEffect(() => {
    if (!running) return;
    timer.current = setTimeout(() => setShown((n) => n + 1), shown === 0 ? 200 : STEP_MS);
    return () => clearTimeout(timer.current);
  }, [running, shown]);

  if (!RUN || own.length === 0 || !network.privacyPools) return null;
  const visible = events.slice(0, shown);
  const now = visible[visible.length - 1]?.at ?? start;
  const othersSoFar = visible.filter((e) => e.kind === "other").length;
  const done = shown >= events.length && events.length > 0;
  const pos = (at: number) => `${String(((at - start) / Math.max(1, end - start)) * 100)}%`;

  return (
    <>
      <SectionHead id="replay" title="Replay the Dec 18–22 transfer" />
      <p className="mb-6 max-w-2xl text-dim">
        The owner&apos;s own 0.02 BNB, from a public wallet to shielded ZEC, step by step from its
        public records, with every other deposit that entered the pool while it waited.
      </p>
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn btn-primary"
            disabled={others === null}
            onClick={() => {
              if (done) setShown(0);
              setPlaying((p) => !p || done);
            }}
          >
            <Roll>
              {others === null ? "Loading the pool…" : running ? "Pause" : done ? "Replay" : "Play"}
            </Roll>
          </button>
          <button
            type="button"
            className="btn"
            disabled={others === null || done}
            onClick={() => {
              setPlaying(false);
              setShown(events.length);
            }}
          >
            <Roll>Skip to the end</Roll>
          </button>
          <span className="ml-auto font-mono text-sm text-dim" data-testid="replay-clock">
            {shown ? `${clock(now)} · +${since(now - start)}` : clock(start)}
          </span>
        </div>

        <div className="relative mt-6 mb-2 h-2 rounded-full bg-line/60" aria-hidden>
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-ember/70 transition-[width] duration-700"
            style={{ width: shown ? pos(now) : "0%" }}
          />
          {events.map((e, i) => (
            <span
              key={`${e.kind}-${String(e.at)}-${String(i)}`}
              className={`absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-bg ${
                i < shown
                  ? e.kind === "own"
                    ? "bg-ember-light"
                    : e.kind === "other"
                      ? "bg-fg"
                      : "bg-dim"
                  : "bg-line-strong"
              }`}
              style={{ left: pos(e.at) }}
            />
          ))}
        </div>
        <p className="mb-4 text-[0.8rem] font-semibold text-faint">
          Other deposits so far: {othersSoFar}
        </p>

        <ol className="grid gap-2" data-testid="replay-events" aria-live="polite">
          {visible.map((e, i) => (
            <li
              key={`${e.kind}-${String(e.at)}-${String(i)}`}
              className="grid grid-cols-[6.5rem_1fr] gap-3 border-t border-line/50 pt-2 text-sm"
            >
              <span className="font-mono text-faint">+{since(e.at - start)}</span>
              {e.kind === "own" ? (
                <span>
                  <Link
                    prefetch={false}
                    href={txHref(e.tx.n)}
                    className="text-fg hover:text-ember-light"
                  >
                    {e.tx.label}
                  </Link>
                  {e.tx.sees[0] && (
                    <span className="block text-dim">Anyone sees: {e.tx.sees[0]}</span>
                  )}
                </span>
              ) : e.kind === "other" ? (
                <span className="text-dim">
                  Someone else deposits {fmtBnb(e.dep.value, 4)} ·{" "}
                  <a
                    href={bscTx(e.dep.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    deposit {e.nth}
                  </a>
                </span>
              ) : (
                <span className="text-faint italic">{e.text}</span>
              )}
            </li>
          ))}
        </ol>

        {done && (
          <p className="mt-5 border-t border-line pt-4 text-sm" data-testid="replay-summary">
            {since(end - start)} from the public deposit to shielded ZEC. {othersSoFar} other
            deposits entered the pool during the wait, and the payout path, from the relayed
            withdrawal on, never names the depositing wallet. Trace it above with your own inputs.
          </p>
        )}
      </Card>
    </>
  );
}
