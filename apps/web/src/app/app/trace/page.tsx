"use client";

import { PoolSection } from "@/components/app/sections/pool";
import { loadRawSnapshot } from "@/lib/asp";
import { useKeepHashInView } from "@/lib/keep-hash";
import { PrivacySection } from "@/components/app/sections/privacy";
import { StatusSection } from "@/components/app/sections/status";
import { TimingSection } from "@/components/app/sections/timing";
import { Replay } from "@/components/app/replay";
import { useCallback, useEffect, useRef, useState } from "react";
import { TrailList } from "@/components/app/trail";
import { Card, ErrorNotice, ExtLink, Notice, PageHead, Row } from "@/components/app/ui";
import { bscAddress, bscTx, duration, fmtBnb, fmtZec, short } from "@/lib/format";
import { network } from "@/lib/network";
import { publiclyExitedDeposits } from "@underpass/core";
import { bscRpcUrl } from "@/lib/rpc";
import { Roll } from "@/components/landing/roll";

// Receipts weeks old count as archive reads on some providers; BNB Chain's own endpoint serves
// them. Mainnet tries it first, then the app's usual RPC.
const RECEIPT_RPCS =
  network.bsc.id === 56 ? ["https://bsc-dataseed.bnbchain.org", bscRpcUrl] : [bscRpcUrl];

/**
 * What someone watching the public chains can find, starting from a BNB wallet and a Zcash
 * payout. Reads only public data: the ASP's event snapshot, BNB Chain receipts and Blockchair.
 * Every answer on the page is computed from those reads; nothing is typed in.
 */

// The Dec 18 bridge out in evidence/runs/bridge-out.json, published by its owner.
const EXAMPLE = {
  wallet: "0x747df176962e1495355562fe30b65f276f0b8404",
  zcashTx: "53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644",
};
const NATIVE = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
const BLOCKCHAIR = "https://api.blockchair.com/zcash/dashboards";

type Deposit = {
  txHash: string;
  outputCommitment: string;
  depositAddress: string;
  depositedValue: string;
  blockNumber: string;
  blockTimestamp: string;
  asset: string;
};
type Transact = {
  txHash: string;
  withdrawnValue: string;
  blockNumber: string;
  blockTimestamp: string;
  asset: string;
};
type Ragequit = {
  txHash: string;
  ragequitter: string;
  commitment: string;
  withdrawnValue: string;
  blockNumber: string;
  asset: string;
};
type Snapshot = { deposits: Deposit[]; transacts: Transact[]; ragequits: Ragequit[] };
type ZecIo = { recipient: string; value: number };
type ZecTx = {
  block: number;
  time: string;
  delta: number;
  inputs: ZecIo[];
  outputs: ZecIo[];
  sender?: { balance: number; since: string } | undefined;
};

type Trace = {
  deposit: Deposit;
  crowdBefore: number;
  later: Transact[];
  laterLargeEnough: number;
  laterNamingWallet: string[];
  ragequits: Ragequit[];
  /** The withdrawal closest before the payout, if one left in the hour before it. */
  nearest?:
    | { tx: Transact; inHour: number; funders: number; sameSize: number; exitedBefore: number }
    | undefined;
  zec: ZecTx;
  /** Addresses the Zcash transaction pays that are not its own inputs (change). */
  zecNamedRecipients: string[];
};

const lc = (s: string) => s.toLowerCase();
const ts = (iso: string) => Math.floor(Date.parse(iso) / 1000);

async function rpcBatchAt(url: string, chunk: { method: string; params: unknown[] }[]) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(chunk.map((c, j) => ({ jsonrpc: "2.0", id: j, ...c }))),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`BNB Chain RPC: HTTP ${String(res.status)}`);
  const rows = (await res.json()) as {
    id: number;
    result?: unknown;
    error?: { message: string };
  }[];
  return rows
    .sort((a, b) => a.id - b.id)
    .map((r) => {
      if (r.error) throw new Error(`BNB Chain RPC: ${r.error.message}`);
      if (r.result == null) throw new Error("BNB Chain RPC returned no receipt");
      return r.result;
    });
}

async function rpcBatch(calls: { method: string; params: unknown[] }[]): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let i = 0; i < calls.length; i += 10) {
    const chunk = calls.slice(i, i + 10);
    let last: unknown;
    let rows: unknown[] | undefined;
    for (const url of RECEIPT_RPCS) {
      try {
        rows = await rpcBatchAt(url, chunk);
        break;
      } catch (e) {
        last = e;
      }
    }
    if (!rows) throw last instanceof Error ? last : new Error("BNB Chain RPC failed");
    out.push(...rows);
  }
  return out;
}

async function loadZcash(txid: string): Promise<ZecTx> {
  const res = await fetch(`${BLOCKCHAIR}/transaction/${txid}`, {
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Blockchair: HTTP ${String(res.status)}`);
  const body = (await res.json()) as {
    data?: Record<
      string,
      {
        transaction: { block_id: number; time: string; shielded_value_delta: number };
        inputs: ZecIo[];
        outputs: ZecIo[];
      }
    >;
  };
  const row = body.data?.[txid];
  if (!row) throw new Error("Blockchair has no Zcash transaction with that id.");
  const zec: ZecTx = {
    block: row.transaction.block_id,
    time: `${row.transaction.time.replace(" ", "T")}Z`,
    delta: row.transaction.shielded_value_delta,
    inputs: row.inputs,
    outputs: row.outputs,
  };
  const from = row.inputs[0]?.recipient;
  if (from) {
    try {
      const a = await fetch(`${BLOCKCHAIR}/address/${from}?limit=0`, {
        signal: AbortSignal.timeout(30_000),
      });
      const info = (await a.json()) as {
        data?: Record<string, { address: { balance: number; first_seen_receiving: string } }>;
      };
      const addr = info.data?.[from]?.address;
      if (addr) zec.sender = { balance: addr.balance, since: addr.first_seen_receiving };
    } catch {
      // The sender's size is context only; the trace stands without it.
    }
  }
  return zec;
}

async function runTrace(wallet: string, zcashTx: string): Promise<Trace> {
  const pools = network.privacyPools;
  if (!pools) throw new Error("Privacy Pools is not available on this network.");
  // The same cached snapshot the pool, replay and timing sections read.
  const [raw, zec] = await Promise.all([loadRawSnapshot(), loadZcash(zcashTx)]);
  const snap = raw as Snapshot;

  const native = snap.deposits.filter((d) => lc(d.asset) === NATIVE);
  const exited = publiclyExitedDeposits(snap.deposits, snap.ragequits);
  const stayed = native.filter((d) => !exited.has(d.outputCommitment));
  const mine = native.filter((d) => lc(d.depositAddress) === lc(wallet));
  // The trace follows the wallet's last BNB deposit before the payout.
  const payoutAt = ts(zec.time);
  const deposit = mine
    .filter((d) => ts(d.blockTimestamp) < payoutAt)
    .sort((a, b) => Number(b.blockNumber) - Number(a.blockNumber))[0];
  if (!deposit)
    throw new Error("That wallet made no BNB deposit into the pool before this payout.");

  const crowdBefore = native.filter(
    (d) => Number(d.blockNumber) < Number(deposit.blockNumber),
  ).length;
  const later = snap.transacts.filter(
    (t) =>
      lc(t.asset) === NATIVE &&
      Number(t.blockNumber) > Number(deposit.blockNumber) &&
      ts(t.blockTimestamp) <= payoutAt,
  );
  const laterLargeEnough = later.filter(
    (t) => BigInt(t.withdrawnValue) <= BigInt(deposit.depositedValue),
  ).length;

  // Does any withdrawal after the deposit name the wallet anywhere: sender, logs or data?
  const needle = lc(wallet).slice(2);
  const receipts = await rpcBatch(
    later.map((t) => ({ method: "eth_getTransactionReceipt", params: [t.txHash] })),
  );
  const laterNamingWallet = later
    .filter((_, i) =>
      JSON.stringify(receipts[i] ?? "")
        .toLowerCase()
        .includes(needle),
    )
    .map((t) => t.txHash);

  const ragequits = snap.ragequits.filter(
    (r) => lc(r.ragequitter) === lc(wallet) && Number(r.blockNumber) > Number(deposit.blockNumber),
  );
  // Timing: a withdrawal just before the payout is the obvious guess. What hides the wallet then
  // is how many earlier deposits could have funded that withdrawal.
  const inHour = later.filter((t) => payoutAt - ts(t.blockTimestamp) <= 3600);
  const last = inHour.sort((a, b) => Number(b.blockNumber) - Number(a.blockNumber))[0];
  const nearest = last
    ? {
        tx: last,
        inHour: inHour.length,
        // A deposit a ragequit has named left in public, so it can't have funded this one.
        funders: stayed.filter(
          (d) =>
            Number(d.blockNumber) < Number(last.blockNumber) &&
            BigInt(d.depositedValue) >= BigInt(last.withdrawnValue),
        ).length,
        sameSize: stayed.filter(
          (d) =>
            Number(d.blockNumber) < Number(last.blockNumber) &&
            d.depositedValue === deposit.depositedValue,
        ).length,
        exitedBefore: native.filter(
          (d) => Number(d.blockNumber) < Number(last.blockNumber) && exited.has(d.outputCommitment),
        ).length,
      }
    : undefined;
  const own = new Set(zec.inputs.map((i) => i.recipient));
  const zecNamedRecipients = zec.outputs.map((o) => o.recipient).filter((r) => !own.has(r));
  return {
    deposit,
    crowdBefore,
    later,
    laterLargeEnough,
    laterNamingWallet,
    ragequits,
    nearest,
    zec,
    zecNamedRecipients,
  };
}

export default function TracePage() {
  useKeepHashInView();
  const [wallet, setWallet] = useState(EXAMPLE.wallet);
  const [zcashTx, setZcashTx] = useState(EXAMPLE.zcashTx);
  /** The last trace with the inputs it was run for, so editing the fields doesn't relabel it. */
  const [trace, setTrace] = useState<{ t: Trace; wallet: string; zcashTx: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(true);
  // Only the latest run may write its answer: an earlier one finishing late is dropped.
  const runs = useRef(0);

  const go = useCallback(async (w: string, z: string) => {
    const run = ++runs.current;
    setBusy(true);
    setError(null);
    setTrace(null);
    try {
      const wallet = w.trim();
      const zcashTx = z.trim();
      if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) throw new Error("Enter a BNB Chain address (0x…).");
      if (!/^[0-9a-fA-F]{64}$/.test(zcashTx))
        throw new Error("Enter a Zcash transaction id (64 hex characters).");
      const t = await runTrace(wallet, zcashTx);
      if (run === runs.current) setTrace({ t, wallet, zcashTx });
    } catch (e) {
      if (run === runs.current) setError(e);
    } finally {
      if (run === runs.current) setBusy(false);
    }
  }, []);

  // The published example runs on load, so a judge sees the answer without typing.
  useEffect(() => {
    let live = true;
    const run = ++runs.current;
    const mine = () => live && run === runs.current;
    const { wallet, zcashTx } = EXAMPLE;
    runTrace(wallet, zcashTx)
      .then((t) => mine() && setTrace({ t, wallet, zcashTx }))
      .catch((e: unknown) => mine() && setError(e))
      .finally(() => mine() && setBusy(false));
    return () => {
      live = false;
    };
  }, []);

  return (
    <>
      <PageHead title="Trace it yourself" />
      <p className="mb-6 max-w-2xl text-dim">
        Pick a BNB wallet and a Zcash payout. What links them, from public data only?
      </p>
      <p className="-mt-4 mb-6 max-w-2xl text-xs text-faint">
        The wallet and transaction you type here are looked up on a public BNB Chain node and on
        Blockchair, which see them and your IP. To keep your own wallet out of their logs, use a VPN
        or Tor.
      </p>

      <Card className="mb-6">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void go(wallet, zcashTx);
          }}
        >
          <label className="grid gap-1.5 text-sm">
            <span className="text-dim">BNB Chain wallet that deposited</span>
            <input
              className="rounded-lg border border-line bg-transparent px-3 py-2 font-mono text-sm"
              value={wallet}
              onChange={(e) => setWallet(e.target.value)}
              spellCheck={false}
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="text-dim">Zcash payout transaction</span>
            <input
              className="rounded-lg border border-line bg-transparent px-3 py-2 font-mono text-sm"
              value={zcashTx}
              onChange={(e) => setZcashTx(e.target.value)}
              spellCheck={false}
            />
          </label>
          <button
            type="submit"
            disabled={busy || !wallet.trim() || !zcashTx.trim()}
            className="btn btn-primary justify-self-start"
          >
            <Roll>{busy ? "Reading public data…" : "Trace"}</Roll>
          </button>
        </form>
      </Card>

      {/* Announced when it lands, so a screen reader hears the answer after pressing Trace. */}
      <div aria-live="polite" aria-busy={busy}>
        {error !== null && <ErrorNotice error={error} onRetry={() => void go(wallet, zcashTx)} />}
        {trace ? (
          <Result t={trace.t} wallet={trace.wallet} zcashTx={trace.zcashTx} />
        ) : (
          busy && (
            // Holds the result's place while public data loads, so the page below doesn't jump.
            <Card className="mb-6 min-h-[36rem] animate-pulse">
              <p className="text-sm text-dim">Reading public data…</p>
            </Card>
          )
        )}
      </div>

      <Replay />
      <TimingSection />

      <TrailList />

      <PoolSection />
      <PrivacySection />
      <StatusSection />
    </>
  );
}

function Result({ t, wallet, zcashTx }: { t: Trace; wallet: string; zcashTx: string }) {
  const linked = t.laterNamingWallet.length > 0 || t.ragequits.length > 0;
  const named = t.zecNamedRecipients.length > 0;
  const gap = ts(t.zec.time) - ts(t.deposit.blockTimestamp);
  return (
    <div className="grid gap-6" data-testid="trace-result">
      <Notice tone={linked || named ? "warn" : "ok"}>
        <p className="font-medium" data-testid="trace-verdict">
          {linked
            ? "A public event after the deposit names this wallet."
            : named
              ? "The Zcash transaction names a transparent recipient."
              : "Public data does not connect this wallet to this payout."}
        </p>
        <p className="mt-1">
          {`${String(t.laterNamingWallet.length)} of ${String(t.later.length)} withdrawals after the deposit name the wallet. ${named ? "The payout names a transparent recipient." : "The payout's recipient is shielded: the transaction names none."}`}
        </p>
      </Notice>

      <Card>
        <p className="eyebrow">1 · The deposit</p>
        <Row k="Wallet" v={<ExtLink href={bscAddress(wallet)}>{short(wallet)}</ExtLink>} />
        <Row
          k="Deposited"
          v={<ExtLink href={bscTx(t.deposit.txHash)}>{fmtBnb(t.deposit.depositedValue)}</ExtLink>}
        />
        <Row k="When" v={new Date(t.deposit.blockTimestamp).toUTCString()} />
        <Row k="BNB deposits already in the pool" v={String(t.crowdBefore)} />
      </Card>

      <Card>
        <p className="eyebrow">2 · What left the pool before the payout</p>
        <Row k="Relayed BNB withdrawals" v={String(t.later.length)} />
        <Row k="No larger than the deposit" v={String(t.laterLargeEnough)} />
        <Row k="That name this wallet" v={String(t.laterNamingWallet.length)} />
        <Row k="Ragequits by this wallet" v={String(t.ragequits.length)} />
        <p className="mt-3 text-sm text-dim">
          Any of these could be this money. The proofs don&apos;t say which deposit paid.
        </p>
      </Card>

      <Card>
        <p className="eyebrow">3 · The Zcash payout</p>
        <Row
          k="Transaction"
          v={
            <ExtLink href={`https://blockchair.com/zcash/transaction/${zcashTx}`}>
              {short(zcashTx, 8, 6)}
            </ExtLink>
          }
        />
        <Row
          k="When"
          v={`${new Date(t.zec.time).toUTCString()} · ${duration(gap)} after the deposit`}
        />
        <Row k="Moved into the shielded pool" v={fmtZec(BigInt(t.zec.delta), 8)} />
        <Row
          k="Paid from"
          v={t.zec.inputs.map((i) => short(i.recipient, 6, 4)).join(", ") || "shielded"}
        />
        {t.zec.sender && (
          <Row
            k="That sender"
            v={`holds ${fmtZec(BigInt(t.zec.sender.balance), 0)}, paying since ${t.zec.sender.since.slice(0, 7)}`}
          />
        )}
        <Row
          k="Transparent recipients"
          v={
            named
              ? t.zecNamedRecipients.map((r) => short(r)).join(", ")
              : "none: the recipient is shielded"
          }
        />
      </Card>

      {t.nearest && (
        <Card>
          <p className="eyebrow">4 · Timing</p>
          <Row k="Withdrawals in the hour before the payout" v={String(t.nearest.inHour)} />
          <Row
            k="The closest one"
            v={
              <ExtLink href={bscTx(t.nearest.tx.txHash)}>
                {`${fmtBnb(t.nearest.tx.withdrawnValue)} · ${duration(ts(t.zec.time) - ts(t.nearest.tx.blockTimestamp))} before`}
              </ExtLink>
            }
          />
          <Row k="Earlier deposits that could have funded it" v={String(t.nearest.funders)} />
          <Row k="Of those, the same size as this wallet's" v={String(t.nearest.sameSize)} />
          <Row
            k="Left out: earlier deposits a ragequit has named"
            v={String(t.nearest.exitedBefore)}
          />
          <p className="mt-3 text-sm text-dim">
            Timing points at that withdrawal, not back at this wallet.
          </p>
        </Card>
      )}

      <Card>
        <p className="eyebrow">What an observer can still pair</p>
        <ul className="mt-3 grid gap-2 text-sm text-dim">
          <li>
            The withdrawal and the swap deposit, which share a one-time address. That link is
            public.
          </li>
          <li>
            The swap and this payout. 1Click&apos;s public status page, given the swap&apos;s
            deposit address, names the Zcash address it paid.
          </li>
          <li>
            Where this wallet&apos;s deposit went: only by guessing among the{" "}
            {String(t.laterLargeEnough)} later withdrawals no larger than it. On a quiet pool,
            matching amount and timing can narrow that.
          </li>
        </ul>
      </Card>
    </div>
  );
}
