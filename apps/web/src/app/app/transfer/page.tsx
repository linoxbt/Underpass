"use client";

import {
  applyEvent,
  checkExitRecipient,
  isTerminal,
  needsSweep,
  type InTransfer,
  type OutTransfer,
  type Transfer,
  privacyReceipt,
} from "@underpass/core";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { RequireUnlock } from "@/components/app/unlock";
import { Card, ExtLink, Notice, PageHead, Row } from "@/components/app/ui";
import { StepBadge, Timeline } from "@/components/app/timeline";
import { exitKnown, hasExited } from "@/lib/flows/exit";
import { fundBridgeIn, fundingInFlight, ragequitIn } from "@/lib/flows/in";
import { discardDraftOut, ragequitOut, resumeDraftDeposit, retryOut } from "@/lib/flows/out";
import { bscAddress, bscTx, fmtBnb, fmtZec, short, zecTx } from "@/lib/format";
import { withTransferLock } from "@/lib/locks";
import { sweepOneTime } from "@/lib/flows/sweep";
import { loadOneTimeKey, loadTransfer, saveTransfer } from "@/lib/transfers";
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
        Not found in this browser.{" "}
        <Link className="underline" href="/app/activity">
          Activity
        </Link>
      </Notice>
    );
  }
  const out = t.direction === "out";
  return (
    <>
      <PageHead
        title={out ? `${fmtBnb(t.facts.amountIn)} → ZEC` : `ZEC → ${fmtBnb(t.facts.noteValue)}`}
        aside={<StepBadge t={t} />}
      />
      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <Card>
          <Timeline t={t} detail={s.live[t.id]?.detail} />
          <Actions t={t} />
          {!isTerminal(t) && (
            <div className="mt-6">
              <Link
                href="/app/settings"
                className="text-sm text-ember-light underline-offset-4 hover:underline"
              >
                Back up this browser&apos;s keys →
              </Link>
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
  const [revealed, setRevealed] = useState<string | null>(null);
  const sweepCheck = sweepTo ? checkExitRecipient(sweepTo, exitKnown(s.transfers, s.owner)) : null;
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
  if (s.paused.has(t.id)) {
    body = (
      <>
        <Notice tone="warn">
          Restored from a backup and paused. Resume only if no other browser is still working on
          this transfer.
        </Notice>
        <button
          type="button"
          className="btn btn-primary mt-4"
          disabled={busy}
          onClick={() => void s.resume(t.id)}
        >
          Resume in this browser
        </button>
      </>
    );
  } else if (t.step === "failed") {
    body = (
      <>
        <Notice tone="bad">{t.error}</Notice>
        <button
          type="button"
          className="btn btn-ghost mt-4"
          disabled={busy}
          onClick={() =>
            run(async () => {
              // Bridge out clears its payout attempt count when it resumes a held payout.
              const n = t.direction === "out" ? retryOut(t) : applyEvent(t, "retry", Date.now());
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
        <Notice tone="warn">Deposit not seen yet.</Notice>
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
          <span className="font-mono text-fg">{fmtZec(t.facts.amountIn, 8)}</span>
          {t.facts.oneClickDeadline
            ? ` · by ${new Date(t.facts.oneClickDeadline).toLocaleTimeString()}`
            : ""}
        </p>
        {fundingInFlight(t as InTransfer) && !busy ? (
          <p className="mt-4 text-sm text-dim">Looking for your ZEC at 1Click…</p>
        ) : (
          <button
            type="button"
            className="btn btn-primary mt-4 w-full"
            disabled={busy || !z.isConnected}
            onClick={() => run(() => fundBridgeIn({ vault }, t as InTransfer, z))}
          >
            {busy ? "Confirm in NoirWallet…" : z.isConnected ? "Send ZEC" : "Connect NoirWallet"}
          </button>
        )}
      </>
    );
  } else if (t.step === "rejected") {
    body = (
      <>
        <Notice tone="warn">Declined by the ASP. Ragequit returns it publicly.</Notice>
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
          {t.direction === "out" ? "Swap refunded." : "Ragequit done."} Send it to a fresh address.
        </Notice>
        {pending ? (
          <p className="mt-4 text-sm text-dim">
            Recovery sent to{" "}
            <span className="font-mono">{short(t.facts.sweepRecipient ?? "")}</span>.{" "}
            <ExtLink href={bscTx(t.facts.sweepTx ?? "")}>View transaction</ExtLink>
          </p>
        ) : (
          <>
            <label className="mt-4 block text-sm">
              <span className="text-dim">To</span>
              <input
                value={sweepTo}
                onChange={(e) => setSweepTo(e.target.value.trim())}
                placeholder="0x… a BNB Chain address"
                spellCheck={false}
                className="mt-2 w-full rounded-xl border border-line bg-transparent px-4 py-3 font-mono text-sm outline-none focus:border-line-strong"
              />
            </label>
            {sweepCheck && !sweepCheck.ok && (
              <p className="mt-2 text-sm text-bad">{sweepCheck.reason}</p>
            )}
            {sweepCheck?.ok && sweepCheck.warning && (
              <p className="mt-2 text-sm text-dim">{sweepCheck.warning}</p>
            )}
          </>
        )}
        <button
          type="button"
          className="btn btn-primary mt-4"
          disabled={busy || (!pending && !sweepCheck?.ok)}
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
        {/* A way out that doesn't depend on Underpass: import the key into any wallet. */}
        <details className="mt-5 text-sm text-dim">
          <summary className="cursor-pointer hover:text-fg">One-time key</summary>
          <p className="mt-2">
            Anyone with this key controls {short(t.facts.oneTimeBscAddress ?? "")}. Import it into a
            wallet only to recover these funds yourself.
          </p>
          {revealed ? (
            <p className="mt-2 font-mono text-xs break-all text-fg select-all">{revealed}</p>
          ) : (
            <button
              type="button"
              className="btn btn-ghost mt-2"
              onClick={() =>
                void loadOneTimeKey(vault, t.id).then((k) =>
                  setRevealed(k?.privateKey ?? "No key for this transfer in this vault."),
                )
              }
            >
              Show key
            </button>
          )}
        </details>
      </>
    );
  } else if (t.direction === "in" && t.step === "in_pool" && !hasExited(t)) {
    body = (
      <Link href={`/app/exit?id=${t.id}`} className="btn btn-primary w-full">
        Exit privately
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

/** What an outside observer sees for this transfer, and what each event pairs with. */
function Receipt({ t }: { t: Transfer }) {
  const out = t.direction === "out";
  const r = privacyReceipt(t);
  return (
    <Card className="relative overflow-hidden">
      <div
        aria-hidden
        className={`absolute inset-0 -z-10 ${out ? "glow-shield" : "glow-public"} opacity-50`}
      />
      <div className="flex items-baseline justify-between">
        <p className="eyebrow">Privacy receipt</p>
        <p className="eyebrow text-faint">pairs with</p>
      </div>
      <div className="mt-2">
        {r.rows.map((row) => (
          <Row
            key={row.event}
            k={row.event}
            v={row.weak ? <span className="text-ember-light">{row.pairsWith}</span> : row.pairsWith}
            mono={false}
          />
        ))}
      </div>
      <p className={`mt-4 text-sm ${r.weak ? "text-ember-light" : "text-shield-light"}`}>
        {r.summary}
      </p>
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
      {!isTerminal(t) && <p className="mt-3 text-xs text-faint">Keep this tab open.</p>}
    </Card>
  );
}
