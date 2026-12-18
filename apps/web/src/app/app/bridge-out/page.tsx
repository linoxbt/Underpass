"use client";

import {
  BNB_DECIMALS,
  HOLD_DEFAULTS,
  formatAmount,
  shieldedPayoutAddress,
  parseAmount,
  zcashAddressKind,
} from "@underpass/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { RequireUnlock } from "@/components/app/unlock";
import { Card, Notice, PageHead, Row } from "@/components/app/ui";
import { StepBadge } from "@/components/app/timeline";
import { estimateBridgeOut } from "@/lib/estimate";
import { holdAvailable, startBridgeOut } from "@/lib/flows/out";
import { duration, fmtBnb, fmtZec, ago } from "@/lib/format";
import { network } from "@/lib/network";
import { useSession } from "@/lib/session";
import { useProving } from "@/lib/use-proving";
import { useSendTx } from "@/lib/use-send-tx";
import { useZcashWallet } from "@/lib/zcash";

export default function BridgeOutPage() {
  return (
    <>
      <PageHead
        tone="shield"
        eyebrow="Bridge out · BNB Chain → Zcash"
        title={
          <>
            BNB in. <span className="text-shield-light">Shielded ZEC</span> out.
          </>
        }
        lead="Deposit BNB into Privacy Pools. Once enough deposits land after yours, a relayer withdraws it to a one-time address and NEAR Intents swaps it straight into your shielded Zcash wallet."
      />
      <RequireUnlock>
        <BridgeOutForm />
      </RequireUnlock>
    </>
  );
}

function BridgeOutForm() {
  const s = useSession();
  const z = useZcashWallet();
  const router = useRouter();
  const [amount, setAmount] = useState("0.05");
  const [recipient, setRecipient] = useState("");
  const [est, setEst] = useState<{ zecOut: bigint; seconds: number | null } | null>(null);
  const [estErr, setEstErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hold, setHold] = useState(false);
  const sendTx = useSendTx();
  const proving = useProving();
  const holdHours = `${String(HOLD_DEFAULTS.minHoldMs / 3_600_000)}–${String(HOLD_DEFAULTS.maxHoldMs / 3_600_000)} h`;

  const to = recipient || z.shieldedAddress || "";
  const wei = parseAmount(amount, BNB_DECIMALS);
  const min = network.privacyPools?.nativeMinDepositWei ?? 0n;
  const kind = to ? zcashAddressKind(to, network.network) : null;
  // What the payout is actually sent to: shielded receivers only (see shieldedPayoutAddress).
  const payout = useMemo(() => {
    if (!to) return { address: null, error: null, stripped: false };
    try {
      const address = shieldedPayoutAddress(to, network.network);
      return { address, error: null, stripped: address !== to.trim() };
    } catch (e) {
      return { address: null, error: e instanceof Error ? e.message : String(e), stripped: false };
    }
  }, [to]);
  const amountOk = wei !== null && wei >= min;
  const ready = amountOk && payout.address !== null && Boolean(s.pool);

  useEffect(() => {
    const dest = payout.address;
    if (!amountOk || !dest || wei === null) return;
    let live = true;
    const h = window.setTimeout(() => {
      estimateBridgeOut(wei, dest)
        .then((r) => live && (setEst(r), setEstErr(null)))
        .catch(
          (e: unknown) =>
            live && (setEst(null), setEstErr(e instanceof Error ? e.message : String(e))),
        );
    }, 500);
    return () => {
      live = false;
      window.clearTimeout(h);
    };
  }, [wei, payout.address, amountOk]);

  const active = s.transfers.filter((t) => t.direction === "out").slice(0, 4);

  return (
    <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
      <Card>
        <label className="eyebrow" htmlFor="amount">
          Amount
        </label>
        <div className="relative mt-2">
          <input
            id="amount"
            inputMode="decimal"
            className="field pr-16 text-2xl"
            value={amount}
            onChange={(e) => setAmount(e.target.value.trim())}
          />
          <span className="absolute top-1/2 right-4 -translate-y-1/2 font-mono text-dim">BNB</span>
        </div>
        {!amountOk && (
          <p className="mt-2 text-sm text-ember-light">
            The pool takes at least {formatAmount(min, BNB_DECIMALS)} BNB per deposit.
          </p>
        )}

        <label className="eyebrow mt-7 block" htmlFor="to">
          Zcash recipient
        </label>
        <input
          id="to"
          className="field mt-2 text-sm"
          placeholder={z.shieldedAddress ?? "u1… shielded address, or connect NoirWallet"}
          value={recipient}
          onChange={(e) => setRecipient(e.target.value.trim())}
        />
        <p className="mt-2 text-sm text-dim">
          {!to
            ? "Connect NoirWallet to use your shielded address, or paste one."
            : payout.error
              ? payout.error
              : payout.stripped
                ? "Unified address with a transparent receiver. Underpass pays only its shielded receivers, so the payout lands in the shielded pool."
                : `Shielded (${kind ?? "unified"}) address. The payout lands straight in the shielded pool.`}
        </p>

        {holdAvailable && (
          <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-fg/[0.02] p-4">
            <input
              type="checkbox"
              className="mt-1 size-4 accent-shield-light"
              checked={hold}
              onChange={(e) => setHold(e.target.checked)}
            />
            <span>
              <span className="block text-sm text-fg">Hold on NEAR&apos;s private shard</span>
              <span className="mt-1 block text-sm text-dim">
                The swapped ZEC waits {holdHours} in a private account before paying out, so the
                payout lands hours after the swap, not minutes. Experimental: not yet run with real
                funds.
              </span>
            </span>
          </label>
        )}

        <div className="mt-7 rounded-xl border border-line bg-fg/[0.02] px-4">
          <Row k="You deposit" v={wei !== null ? fmtBnb(wei) : "—"} />
          <Row k="Relayer fee (est.)" v="0.10%" />
          <Row
            k="You receive (est.)"
            v={est ? fmtZec(est.zecOut) : estErr ? "quote unavailable" : "…"}
          />
          <Row k="Swap time once released" v={est?.seconds ? duration(est.seconds) : "—"} />
          <Row k="Release" v="after 5 later deposits and 24 h" mono={false} />
          {hold && <Row k="Payout" v={`${holdHours} after the swap`} mono={false} />}
        </div>
        {estErr && <p className="mt-3 text-sm text-ember-light">{estErr}</p>}

        <button
          type="button"
          className="btn btn-primary mt-7 w-full py-3.5"
          disabled={!ready || busy}
          onClick={() => {
            if (!s.vault || !s.pool || !s.owner || !sendTx || wei === null || !payout.address)
              return;
            setBusy(true);
            setErr(null);
            startBridgeOut(
              { vault: s.vault, pool: s.pool, owner: s.owner },
              { amountWei: wei, zcashRecipient: payout.address, hold },
              sendTx,
            )
              .then((t) => {
                s.upsert(t);
                router.push(`/app/transfer?id=${t.id}`);
              })
              .catch((e: unknown) =>
                setErr(e instanceof Error ? (e.message.split("\n")[0] ?? "") : String(e)),
              )
              .finally(() => setBusy(false));
          }}
        >
          {busy
            ? proving
              ? "Building the deposit proof…"
              : "Confirm in your wallet…"
            : "Deposit into the pool"}
        </button>
        {!s.pool && <p className="mt-3 text-sm text-dim">Opening your pool account…</p>}
        {err && <p className="mt-3 text-sm text-bad">{err}</p>}
      </Card>

      <div className="flex flex-col gap-6">
        <Notice>
          The deposit is public: anyone can see your wallet put BNB into the pool. What nobody can
          see is which later withdrawal is yours, or where it went. Underpass will not spend your
          note until <span className="text-fg">5 more deposits</span> and{" "}
          <span className="text-fg">24 hours</span> have passed.
        </Notice>
        <Card>
          <p className="eyebrow">Your bridge-outs</p>
          {active.length === 0 ? (
            <p className="mt-3 text-sm text-dim">None yet on this device.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {active.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/app/transfer?id=${t.id}`}
                    className="flex items-center justify-between gap-3 py-3 hover:opacity-80"
                  >
                    <span>
                      <span className="block font-mono text-sm">{fmtBnb(t.facts.amountIn)}</span>
                      <span className="text-xs text-faint">{ago(t.createdAt)}</span>
                    </span>
                    <StepBadge t={t} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
