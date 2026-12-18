"use client";

import {
  applyEvent,
  isTerminal,
  needsSweep,
  type InTransfer,
  type OutTransfer,
  type Transfer,
} from "@underpass/core";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { RequireUnlock } from "@/components/app/unlock";
import { Card, ExtLink, Notice, PageHead, Row } from "@/components/app/ui";
import { StepBadge, Timeline } from "@/components/app/timeline";
import { hasExited } from "@/lib/flows/exit";
import { fundBridgeIn, ragequitIn } from "@/lib/flows/in";
import { discardDraftOut, ragequitOut, resumeDraftDeposit } from "@/lib/flows/out";
import { bscAddress, bscTx, fmtBnb, fmtZec, short, zecTx } from "@/lib/format";
import { withTransferLock } from "@/lib/locks";
import { sweepOneTime } from "@/lib/flows/sweep";
import { loadTransfer, saveTransfer } from "@/lib/transfers";
import { useSession } from "@/lib/session";
import { useSendTx } from "@/lib/use-send-tx";
import { useZcashWallet } from "@/lib/zcash";
import { useRouter } from "next/navigation";

export default function TransferPage() {
  return (
    <RequireUnlock needsBridge={false}>
      <Suspense>
        <TransferView />
      </Suspense>
    </RequireUnlock>
  );
}

function TransferView() {
  const id = useSearchParams().get("id");
  const s = useSession();
  const t = s.transfers.find((x) => x.id === id);
  if (!t) {
    return (
      <Notice>
        No transfer with that id in this browser&apos;s vault.{" "}
        <Link className="underline" href="/app/activity">
          See all activity
        </Link>
        .
      </Notice>
    );
  }
  const out = t.direction === "out";
  return (
    <>
      <PageHead
        tone={out ? "shield" : "public"}
        eyebrow={`${out ? "Bridge out" : "Bridge in"} · ${short(t.id, 8, 0).replace("…", "")}`}
        title={
          out
            ? `${fmtBnb(t.facts.amountIn)} to shielded ZEC`
            : `${fmtBnb(t.facts.noteValue)} into the pool`
        }
      />
      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <Card>
          <div className="mb-6 flex items-center justify-between">
            <p className="eyebrow">Progress</p>
            <StepBadge t={t} />
          </div>
          <Timeline t={t} detail={s.live[t.id]?.detail} />
          <Actions t={t} />
          {!isTerminal(t) && (
            <div className="mt-6">
              <Notice>
                This transfer&apos;s one-time key exists only in this browser.{" "}
                <Link href="/app/settings" className="underline underline-offset-4">
                  Download an encrypted backup
                </Link>{" "}
                before you clear site data or switch browsers.
              </Notice>
            </div>
          )}
        </Card>
        <div className="flex flex-col gap-6">
          <Receipt t={t} />
          <Facts t={t} />
        </div>
      </div>
    </>
  );
}

function Actions({ t }: { t: Transfer }) {
  const s = useSession();
  const z = useZcashWallet();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sweepTo, setSweepTo] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const sendTx = useSendTx();
  const router = useRouter();
  /**
   * A user action holds the transfer's lock (waiting out a background step in any tab) and
   * refuses to act on a copy another tab has since moved on.
   */
  const run = (f: () => Promise<Transfer>) => {
    setBusy(true);
    setErr(null);
    setInfo(null);
    const vaultNow = s.vault;
    withTransferLock(t.id, async () => {
      const fresh = vaultNow ? await loadTransfer(vaultNow, t.id) : undefined;
      if (fresh && fresh.updatedAt !== t.updatedAt) {
        s.upsert(fresh);
        throw new Error("This transfer moved on in another tab. Check its new state, then retry.");
      }
      return f();
    })
      .then((n) => s.upsert(n))
      .catch((e: unknown) =>
        setErr(e instanceof Error ? (e.message.split("\n")[0] ?? "") : String(e)),
      )
      .finally(() => setBusy(false));
  };
  const vault = s.vault;
  if (!vault) return null;

  let body: ReactNode = null;
  if (t.step === "failed") {
    body = (
      <>
        <Notice tone="bad">{t.error}</Notice>
        <button
          type="button"
          className="btn btn-ghost mt-4"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const n = applyEvent(t, "retry", Date.now());
              await saveTransfer(vault, n);
              return n;
            })
          }
        >
          Try again from “{t.resumeStep}”
        </button>
      </>
    );
  } else if (t.direction === "out" && t.step === "draft") {
    body = (
      <>
        <Notice tone="warn">
          This deposit was prepared but Underpass never saw your wallet send it. “Check deposit”
          looks for it on-chain first and only asks your wallet again if it isn’t there.
        </Notice>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !s.pool || !sendTx || !s.owner}
            onClick={() =>
              run(async () => {
                if (!s.pool || !sendTx || !s.owner) throw new Error("Unlock and connect first.");
                return resumeDraftDeposit(
                  { vault, pool: s.pool, owner: s.owner },
                  t as OutTransfer,
                  sendTx,
                );
              })
            }
          >
            Check deposit
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setErr(null);
              withTransferLock(t.id, () => discardDraftOut({ vault }, t as OutTransfer))
                .then(async () => {
                  await s.refresh();
                  router.push("/app/activity");
                })
                .catch((e: unknown) =>
                  setErr(e instanceof Error ? (e.message.split("\n")[0] ?? "") : String(e)),
                )
                .finally(() => setBusy(false));
            }}
          >
            Discard
          </button>
        </div>
      </>
    );
  } else if (t.direction === "in" && t.step === "funding") {
    body = (
      <>
        <p className="text-sm text-dim">
          Send exactly <span className="font-mono text-fg">{fmtZec(t.facts.amountIn, 8)}</span> from
          your shielded balance before{" "}
          {t.facts.oneClickDeadline
            ? new Date(t.facts.oneClickDeadline).toLocaleTimeString()
            : "the quote expires"}
          .
        </p>
        <button
          type="button"
          className="btn btn-primary mt-4 w-full"
          disabled={busy || !z.isConnected}
          onClick={() => run(() => fundBridgeIn({ vault }, t as InTransfer, z))}
        >
          {busy
            ? "Confirm in NoirWallet…"
            : z.isConnected
              ? "Send ZEC from NoirWallet"
              : "Connect NoirWallet first"}
        </button>
      </>
    );
  } else if (t.step === "rejected") {
    body = (
      <>
        <Notice tone="warn">
          The ASP declined this deposit. You can always take it back out: a ragequit returns it to
          the address that deposited it, publicly.
        </Notice>
        <button
          type="button"
          className="btn btn-ghost mt-4"
          disabled={busy || (t.direction === "out" && !s.pool)}
          onClick={() =>
            run(() =>
              t.direction === "out" && s.pool && s.owner
                ? ragequitOut({ vault, pool: s.pool, owner: s.owner }, t as OutTransfer)
                : ragequitIn({ vault }, t as InTransfer),
            )
          }
        >
          Ragequit
        </button>
      </>
    );
  } else if (needsSweep(t)) {
    const pending = Boolean(t.facts.sweepTx);
    body = (
      <>
        <Notice tone="warn">
          {t.direction === "out"
            ? "1Click refunded the swap to this transfer's one-time address."
            : "The ragequit returned the BNB to this transfer's one-time address."}{" "}
          Move it to an address you control. Sending it to the wallet you bridged from links the two
          publicly; a fresh address keeps them apart.
        </Notice>
        {pending ? (
          <p className="mt-4 text-sm text-dim">
            Recovery sent to{" "}
            <span className="font-mono">{short(t.facts.sweepRecipient ?? "")}</span>.{" "}
            <ExtLink href={bscTx(t.facts.sweepTx ?? "")}>View transaction</ExtLink>
          </p>
        ) : (
          <label className="mt-4 block text-sm">
            <span className="text-dim">Send to</span>
            <input
              value={sweepTo}
              onChange={(e) => setSweepTo(e.target.value.trim())}
              placeholder="0x… a BNB Chain address"
              spellCheck={false}
              className="mt-2 w-full rounded-xl border border-line bg-transparent px-4 py-3 font-mono text-sm outline-none focus:border-line-strong"
            />
          </label>
        )}
        <button
          type="button"
          className="btn btn-primary mt-4"
          disabled={busy || (!pending && !sweepTo)}
          onClick={() =>
            run(async () => {
              const r = await sweepOneTime(vault, t, sweepTo);
              if (r.status === "pending")
                setInfo("Recovery is pending on BNB Chain; check again shortly.");
              return r.transfer;
            })
          }
        >
          {pending ? "Check recovery" : "Recover BNB"}
        </button>
      </>
    );
  } else if (t.direction === "in" && t.step === "in_pool" && !hasExited(t)) {
    body = (
      <Link href={`/app/exit?id=${t.id}`} className="btn btn-primary w-full">
        Exit this note privately
      </Link>
    );
  }
  if (!body) return null;
  return (
    <div className="mt-8 border-t border-line pt-6">
      {body}
      {info && <p className="mt-3 text-sm text-dim">{info}</p>}
      {err && <p className="mt-3 text-sm text-bad">{err}</p>}
    </div>
  );
}

/** What an outside observer can see, and what they can pair, for this one transfer. */
function Receipt({ t }: { t: Transfer }) {
  const out = t.direction === "out";
  const set = t.facts.laterDepositsAtSpend;
  const items: { label: string; seen: string; pairs: string }[] = out
    ? [
        {
          label: "Your deposit",
          seen: "Your wallet put BNB into the pool.",
          pairs: "Nothing. It ends at the pool.",
        },
        {
          label: "Relayed withdrawal",
          seen: "The relayer paid BNB to a fresh address.",
          pairs:
            set === undefined
              ? "Any of the deposits before it."
              : `Any of at least ${String(set)} later deposits, plus every earlier one.`,
        },
        {
          label: "Swap deposit",
          seen: "The fresh address paid 1Click.",
          pairs: "The withdrawal above. Neither names you.",
        },
        ...(t.facts.holdAccount
          ? [
              {
                label: "Private hold",
                seen: "Nothing public: the ZEC waited on NEAR's private shard.",
                pairs: "Nothing visible to pair.",
              },
              {
                label: "ZEC payout",
                seen: "1Click paid a shielded Zcash address, hours after the swap.",
                pairs:
                  "Every swap in the hold window, not just this one. The recipient stays shielded.",
              },
            ]
          : [
              {
                label: "ZEC payout",
                seen: "1Click paid a shielded Zcash address.",
                pairs: "The swap deposit, by timing. The recipient stays shielded.",
              },
            ]),
      ]
    : [
        {
          label: "ZEC payment",
          seen: "A shielded Zcash spend to 1Click.",
          pairs: "Nothing on Zcash: sender and amount stay shielded.",
        },
        {
          label: "BNB payout",
          seen: "1Click paid a fresh BSC address.",
          pairs: "The ZEC payment, by timing. Neither names you.",
        },
        {
          label: "Pool deposit",
          seen: "The fresh address deposited into the pool.",
          pairs: "The BNB payout. Still no known wallet.",
        },
        {
          label: "Private exit",
          seen: "The relayer paid your chosen address.",
          pairs: "Any deposit before it.",
        },
      ];
  return (
    <Card className="relative overflow-hidden">
      <div
        aria-hidden
        className={`absolute inset-0 -z-10 ${out ? "glow-shield" : "glow-public"} opacity-50`}
      />
      <p className="eyebrow">Privacy receipt</p>
      <p className="mt-2 font-display text-xl tracking-tight">
        {out
          ? "No public event links your BSC wallet to your Zcash wallet."
          : "No public event links your Zcash wallet to the pool note."}
      </p>
      <ul className="mt-5 space-y-4">
        {items.map((i) => (
          <li key={i.label} className="grid grid-cols-[7.5rem_1fr] gap-3 text-sm">
            <span className="text-dim">{i.label}</span>
            <span>
              <span className="block">{i.seen}</span>
              <span className="block text-faint">Pairs with: {i.pairs}</span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Facts({ t }: { t: Transfer }) {
  const f = t.facts;
  const link = (href: string, v: string) => <ExtLink href={href}>{short(v)}</ExtLink>;
  return (
    <Card>
      <p className="eyebrow mb-2">Details</p>
      {f.depositTx && <Row k="Pool deposit" v={link(bscTx(f.depositTx), f.depositTx)} />}
      {f.oneTimeBscAddress && (
        <Row k="One-time address" v={link(bscAddress(f.oneTimeBscAddress), f.oneTimeBscAddress)} />
      )}
      {f.withdrawTx && <Row k="Relayed withdrawal" v={link(bscTx(f.withdrawTx), f.withdrawTx)} />}
      {f.forwardTx && <Row k="Swap deposit" v={link(bscTx(f.forwardTx), f.forwardTx)} />}
      {f.oneClickDepositAddress && (
        <Row k="1Click deposit address" v={short(f.oneClickDepositAddress)} />
      )}
      {f.amountOut && (
        <Row
          k={t.direction === "out" ? "Quoted ZEC" : "Quoted BNB"}
          v={t.direction === "out" ? fmtZec(f.amountOut) : fmtBnb(f.amountOut)}
        />
      )}
      {f.holdAccount && <Row k="Private account" v={short(f.holdAccount)} />}
      {f.holdAmount && <Row k="Held" v={fmtZec(f.holdAmount)} />}
      {f.payoutAt !== undefined && !f.zcashTx && (
        <Row k="Payout from" v={new Date(f.payoutAt).toLocaleString()} />
      )}
      {f.payoutIntentHash && <Row k="Payout intent" v={short(f.payoutIntentHash)} />}
      {f.zcashRecipient && <Row k="Zcash recipient" v={short(f.zcashRecipient, 8, 6)} />}
      {f.zcashTx && <Row k="Zcash transaction" v={link(zecTx(f.zcashTx), f.zcashTx)} />}
      {f.exitTx && <Row k="Private exit" v={link(bscTx(f.exitTx), f.exitTx)} />}
      {!f.exitTx && f.exitedAt !== undefined && (
        <Row k="Private exit" v={`done, to ${short(f.exitRecipient)}`} />
      )}
      {f.relayerFee && <Row k="Relayer fee" v={fmtBnb(f.relayerFee)} />}
      {f.ragequitTx && <Row k="Ragequit" v={link(bscTx(f.ragequitTx), f.ragequitTx)} />}
      {f.sweepTx && <Row k="Recovery" v={link(bscTx(f.sweepTx), f.sweepTx)} />}
      <Row k="Started" v={new Date(t.createdAt).toLocaleString()} />
      {!isTerminal(t) && (
        <p className="mt-3 text-xs text-faint">
          Keep this tab open and the steps run on their own.
        </p>
      )}
    </Card>
  );
}
