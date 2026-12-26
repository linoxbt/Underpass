"use client";

import { STANDARD_WAIT } from "@underpass/core";
import Link from "next/link";
import { erc20Abi } from "viem";
import { useAccount, useBalance, useReadContract } from "wagmi";
import { DepositChart } from "@/components/app/deposit-chart";
import { KeptValue } from "@/components/app/kept";
import { byAttention, TransferRows } from "@/components/app/transfer-list";
import { Card, CardTitle, PageHead, Stat, StatStrip } from "@/components/app/ui";
import { LockScreen, UnlockInline } from "@/components/app/unlock";
import { duration, fmtBnb, fmtUsdt } from "@/lib/format";
import { holdings } from "@/lib/holdings";
import { network } from "@/lib/network";
import { usePoolNumbersState, waitAtRate } from "@/lib/pool-stats";
import { useSession } from "@/lib/session";
import { transfersOnDevice, useLockedTransferCount } from "@/lib/use-stored-transfers";

const ACTIONS = [
  ["Keep", "/app/keep?dir=out"],
  ["Bring back", "/app/keep?dir=in"],
  ["Spend", "/app/send"],
  ["Withdraw", "/app/exit"],
] as const;

/** Rows shown here; Activity has them all. */
const LATEST = 6;

/** The owner's own page: where their money is, what needs them, and the pool it hides in. */
export default function DashboardPage() {
  const { address } = useAccount();
  if (!address) return <LockScreen title="Dashboard" page />;
  return (
    <>
      <PageHead title="Dashboard" about="dashboard" />
      <Money address={address} />
      <nav aria-label="Actions" className="my-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {ACTIONS.map(([label, href], i) => (
          <Link
            key={href}
            prefetch={false}
            href={href}
            className={`btn h-12 w-full text-[15px] ${i === 0 ? "btn-primary" : "btn-ghost"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <Latest />
        </div>
        <PoolCard />
      </div>
    </>
  );
}

/** Wallet, on the way, pool, kept: every place Underpass can have your money, in that order. */
function Money({ address }: { address: `0x${string}` }) {
  const s = useSession();
  const chainId = network.bsc.id;
  const usdtToken = network.privacyPools?.usdt ?? undefined;
  const bnb = useBalance({ address, chainId });
  const usdt = useReadContract({
    address: usdtToken,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [address],
    chainId,
    query: { enabled: Boolean(usdtToken) },
  });
  const h = holdings(s.transfers);
  const way = h.toZcash.bnb + h.toPool.bnb;
  const moving = h.toZcash.count + h.toPool.count;
  // Locked, this device's transfers can't be read, and 0 would say there are none.
  const open = s.vault !== null;
  return (
    <StatStrip label="Money">
      <Stat
        label="Wallet"
        about="wallet"
        value={bnb.data ? <Bnb wei={bnb.data.value} /> : bnb.isError ? "—" : "…"}
        sub={
          usdtToken &&
          (usdt.data !== undefined ? fmtUsdt(usdt.data) : usdt.isError ? "USDT —" : "USDT …")
        }
      />
      <Stat
        label="On the way"
        about="way"
        value={
          !open ? (
            "—"
          ) : way === 0n && h.toZcash.usdt > 0n ? (
            fmtUsdt(h.toZcash.usdt)
          ) : (
            <Bnb wei={way} />
          )
        }
        sub={
          !open
            ? "Locked"
            : `${way > 0n && h.toZcash.usdt > 0n ? `${fmtUsdt(h.toZcash.usdt)} · ` : ""}${String(moving)} ${moving === 1 ? "transfer" : "transfers"}`
        }
      />
      <Stat
        label="In the pool"
        about="inPool"
        value={open ? <Bnb wei={h.pool.bnb} /> : "—"}
        sub={
          !open
            ? "Locked"
            : `${String(h.pool.count)} ${h.pool.count === 1 ? "deposit" : "deposits"}`
        }
      />
      <Stat
        label="Kept"
        about="shielded"
        value={<KeptValue />}
        sub={
          h.pockets > 0
            ? `Zcash · ${String(h.pockets)} ${h.pockets === 1 ? "Pocket" : "Pockets"}`
            : "Zcash"
        }
      />
    </StatStrip>
  );
}

function Bnb({ wei }: { wei: bigint }) {
  return (
    <>
      {wei === 0n ? "0" : fmtBnb(wei, 4).replace(" BNB", "")}
      <span className="ml-1 text-xs font-normal text-faint">BNB</span>
    </>
  );
}

function Latest() {
  const s = useSession();
  const stored = useLockedTransferCount();
  const list = byAttention(s.transfers);
  return (
    <section className="card overflow-hidden" data-testid="dashboard-activity">
      <div className="px-5 pt-5 sm:px-6 sm:pt-6">
        <CardTitle
          about="recent"
          aside={
            list.length > 0 && (
              <Link prefetch={false} href="/app/activity" className="link-accent text-sm">
                All
              </Link>
            )
          }
        >
          Activity
        </CardTitle>
      </div>
      {!s.vault ? (
        <div className="grid gap-4 px-5 pb-6 sm:px-6">
          {!!stored && <p className="num text-sm text-dim">{transfersOnDevice(stored)}</p>}
          <UnlockInline />
        </div>
      ) : list.length === 0 ? (
        <p className="px-5 pb-6 text-sm text-faint sm:px-6">None</p>
      ) : (
        <>
          {list.some((t) => s.live[t.id]?.sign) && (
            <div className="px-5 pb-5 sm:px-6">
              <UnlockInline label="Sign" primary />
            </div>
          )}
          <div className="border-t border-line">
            <TransferRows list={list.slice(0, LATEST)} />
          </div>
        </>
      )}
    </section>
  );
}

function PoolCard() {
  const p = usePoolNumbersState();
  if (p.state === "off") return null;
  const bnb = p.state === "ok" ? p.numbers.bnb : null;
  const pace = waitAtRate(bnb, STANDARD_WAIT);
  const blank = p.state === "loading" ? "…" : "—";
  return (
    <Card>
      <CardTitle
        about="pool"
        aside={
          <Link prefetch={false} href="/app/trace#pool" className="link-accent text-sm">
            All
          </Link>
        }
      >
        Pool
      </CardTitle>
      <div className="mb-6 grid grid-cols-2 gap-4">
        <Stat label="Wait" value={pace ? `~${duration(pace)}` : blank} />
        <Stat label="30 days" value={bnb ? bnb.month : blank} sub="deposits" />
      </div>
      {bnb?.days && <DepositChart data={bnb.days} compact />}
    </Card>
  );
}
