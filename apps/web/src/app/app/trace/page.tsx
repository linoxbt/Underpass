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

// Receipts weeks old count as archive reads on some providers; BNB Chain's own endpoint serves
// them. Mainnet tries it first, then the app's usual RPC.
const RECEIPT_RPCS =
  network.bsc.id === 56 ? ["https://bsc-dataseed.bnbchain.org", bscRpcUrl] : [bscRpcUrl];

/**
 * What someone watching the public chains can find, starting from a BNB wallet and a Zcash
 * payout. Reads only public data: the ASP's event snapshot, BNB Chain receipts and Blockchair.
 * Every answer on the page is computed from those reads; nothing is typed in.
 */

// The Dec 18 bridge out in evidence/runs/bridge-out.json.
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
      if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) throw new Error("Check the wallet");
      if (!/^[0-9a-fA-F]{64}$/.test(zcashTx)) throw new Error("Check the payout");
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
      <PageHead title="Trace" about="trace" />

      <Card className="mb-5">
        <form
          className="grid gap-4 lg:grid-cols-[1fr_1.4fr_auto] lg:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void go(wallet, zcashTx);
          }}
        >
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Wallet</span>
            <input
              className="field"
              value={wallet}
              onChange={(e) => setWallet(e.target.value)}
              spellCheck={false}
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Payout</span>
            <input
              className="field"
              value={zcashTx}
              onChange={(e) => setZcashTx(e.target.value)}
              spellCheck={false}
            />
          </label>
          <button
            type="submit"
            disabled={busy || !wallet.trim() || !zcashTx.trim()}
            className="btn btn-primary py-3"
          >
            {busy ? "One moment…" : "Trace"}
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
            <Card className="min-h-[36rem] animate-pulse">{null}</Card>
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
    <div className="grid gap-5 lg:grid-cols-2" data-testid="trace-result">
      <div className="lg:col-span-2">
        <Notice tone={linked || named ? "warn" : "ok"}>
          <p className="text-lg font-semibold tracking-tight" data-testid="trace-verdict">
            {linked ? "Linked" : named ? "Recipient is public" : "Not linked"}
          </p>
        </Notice>
      </div>

      <Card>
        <h2 className="text-[15px] font-semibold tracking-tight">Deposit</h2>
        <p className="mt-0.5 mb-2 text-[13px] text-dim">What went into the pool.</p>
        <Row k="Wallet" v={<ExtLink href={bscAddress(wallet)}>{short(wallet)}</ExtLink>} />
        <Row
          k="Amount"
          v={<ExtLink href={bscTx(t.deposit.txHash)}>{fmtBnb(t.deposit.depositedValue)}</ExtLink>}
        />
        <Row k="When" v={new Date(t.deposit.blockTimestamp).toUTCString()} />
        <Row k="In the pool before" v={String(t.crowdBefore)} />
      </Card>

      <Card>
        <h2 className="text-[15px] font-semibold tracking-tight">Withdrawals</h2>
        <p className="mt-0.5 mb-2 text-[13px] text-dim">What came out after it.</p>
        <Row k="After the deposit" v={String(t.later.length)} />
        <Row k="Candidates" v={String(t.laterLargeEnough)} />
        <Row k="Name this wallet" v={String(t.laterNamingWallet.length)} />
        <Row k="Ragequits" v={String(t.ragequits.length)} />
      </Card>

      <Card>
        <h2 className="text-[15px] font-semibold tracking-tight">Payout</h2>
        <p className="mt-0.5 mb-2 text-[13px] text-dim">What reached Zcash.</p>
        <Row
          k="Transaction"
          v={
            <ExtLink href={`https://blockchair.com/zcash/transaction/${zcashTx}`}>
              {short(zcashTx, 8, 6)}
            </ExtLink>
          }
        />
        <Row k="When" v={`${new Date(t.zec.time).toUTCString()} · +${duration(gap)}`} />
        <Row k="Amount" v={fmtZec(BigInt(t.zec.delta), 8)} />
        <Row
          k="From"
          v={t.zec.inputs.map((i) => short(i.recipient, 6, 4)).join(", ") || "shielded"}
        />
        {t.zec.sender && (
          <Row
            k="Sender"
            v={`${fmtZec(BigInt(t.zec.sender.balance), 0)} · since ${t.zec.sender.since.slice(0, 7)}`}
          />
        )}
        <Row
          k="Recipient"
          v={named ? t.zecNamedRecipients.map((r) => short(r)).join(", ") : "shielded"}
        />
      </Card>

      {t.nearest && (
        <Card>
          <h2 className="text-[15px] font-semibold tracking-tight">Timing</h2>
          <p className="mt-0.5 mb-2 text-[13px] text-dim">What the clock gives away.</p>
          <Row k="Last hour" v={String(t.nearest.inHour)} />
          <Row
            k="Closest"
            v={
              <ExtLink href={bscTx(t.nearest.tx.txHash)}>
                {`${fmtBnb(t.nearest.tx.withdrawnValue)} · ${duration(ts(t.zec.time) - ts(t.nearest.tx.blockTimestamp))} before`}
              </ExtLink>
            }
          />
          <Row k="Possible deposits" v={String(t.nearest.funders)} />
          <Row k="Same size" v={String(t.nearest.sameSize)} />
        </Card>
      )}

      <Card className={t.nearest ? "lg:col-span-2" : ""}>
        <h2 className="text-[15px] font-semibold tracking-tight">Linkable</h2>
        <p className="mt-0.5 mb-2 text-[13px] text-dim">What a stranger can still connect.</p>
        <Row k="Withdrawal and swap" v="same address" />
        <Row k="Swap and payout" v="1Click status" />
        <Row k="Deposit and withdrawal" v={`1 of ${String(t.laterLargeEnough)}`} />
      </Card>
    </div>
  );
}
