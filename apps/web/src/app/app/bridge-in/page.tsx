"use client";

import { BNB_DECIMALS, formatAmount, parseAmount } from "@underpass/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RequireUnlock } from "@/components/app/unlock";
import { Card, Notice, PageHead, Row } from "@/components/app/ui";
import { StepBadge } from "@/components/app/timeline";
import { ZecButton } from "@/components/app/wallets";
import { estimateBridgeIn } from "@/lib/estimate";
import { startBridgeIn } from "@/lib/flows/in";
import { ago, duration, fmtBnb, fmtZec } from "@/lib/format";
import { network } from "@/lib/network";
import { useSession } from "@/lib/session";
import { useZcashWallet } from "@/lib/zcash";

export default function BridgeInPage() {
  return (
    <>
      <PageHead
        tone="public"
        eyebrow="Bridge in · Zcash → BNB Chain"
        title={
          <>
            Shielded ZEC in. <span className="text-public-light">A private pool note</span> out.
          </>
        }
        lead="Pay ZEC from NoirWallet's shielded balance. The BNB lands at a one-time address only this browser controls, which deposits it into Privacy Pools under a one-time account. Exit it later to any address."
      />
      <RequireUnlock>
        <BridgeInForm />
      </RequireUnlock>
    </>
  );
}

function BridgeInForm() {
  const s = useSession();
  const z = useZcashWallet();
  const router = useRouter();
  const [amount, setAmount] = useState("0.05");
  const [est, setEst] = useState<{ zecIn: bigint; seconds: number | null } | null>(null);
  const [estErr, setEstErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const wei = parseAmount(amount, BNB_DECIMALS);
  const min = network.privacyPools?.nativeMinDepositWei ?? 0n;
  const amountOk = wei !== null && wei >= min;
  const refund = z.shieldedAddress ?? z.transparentAddress;

  useEffect(() => {
    if (!amountOk || wei === null || !refund) return;
    let live = true;
    const h = window.setTimeout(() => {
      estimateBridgeIn(wei, refund)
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
  }, [wei, amountOk, refund]);

  const mine = s.transfers.filter((t) => t.direction === "in").slice(0, 4);

  return (
    <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
      <Card>
        {!z.isConnected && (
          <div className="mb-7 flex items-center justify-between gap-4 rounded-xl border border-shield/40 bg-shield-deep/60 px-4 py-3">
            <p className="text-sm text-shield-light">
              Connect NoirWallet to pay from your shielded ZEC.
            </p>
            <ZecButton />
          </div>
        )}
        <label className="eyebrow" htmlFor="amount">
          BNB to land in the pool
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

        <div className="mt-7 rounded-xl border border-line bg-fg/[0.02] px-4">
          <Row k="Lands in the pool" v={wei !== null ? fmtBnb(wei) : "—"} />
          <Row k="Plus gas for the one-time account" v="≈ a few cents" mono={false} />
          <Row
            k="You pay (est.)"
            v={
              est
                ? fmtZec(est.zecIn)
                : estErr
                  ? "quote unavailable"
                  : refund
                    ? "…"
                    : "connect NoirWallet"
            }
          />
          <Row k="Swap time" v={est?.seconds ? duration(est.seconds) : "—"} />
          <Row k="Refunds go to" v="your shielded address" mono={false} />
        </div>
        {estErr && <p className="mt-3 text-sm text-ember-light">{estErr}</p>}

        <button
          type="button"
          className="btn btn-primary mt-7 w-full py-3.5"
          disabled={!amountOk || !z.isConnected || busy}
          onClick={() => {
            if (!s.vault || wei === null) return;
            setBusy(true);
            setErr(null);
            startBridgeIn({ vault: s.vault }, { depositWei: wei, zcash: z })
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
          {busy ? "Locking the quote…" : "Lock the quote"}
        </button>
        <p className="mt-3 text-sm text-dim">
          You confirm the ZEC payment in NoirWallet on the next screen.
        </p>
        {err && <p className="mt-3 text-sm text-bad">{err}</p>}
      </Card>

      <div className="flex flex-col gap-6">
        <Notice>
          No wallet you have used before ever touches BNB Chain here. The one-time address and its
          pool account exist only in this browser&apos;s encrypted vault, so{" "}
          <span className="text-fg">keep this browser</span> until you have exited the note.
        </Notice>
        <Card>
          <p className="eyebrow">Your bridge-ins</p>
          {mine.length === 0 ? (
            <p className="mt-3 text-sm text-dim">None yet on this device.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {mine.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/app/transfer?id=${t.id}`}
                    className="flex items-center justify-between gap-3 py-3 hover:opacity-80"
                  >
                    <span>
                      <span className="block font-mono text-sm">{fmtBnb(t.facts.noteValue)}</span>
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
