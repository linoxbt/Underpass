"use client";

import {
  applyEvent,
  checkExitRecipient,
  needsSweep,
  type InTransfer,
  type OutTransfer,
  type Transfer,
} from "@underpass/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ExtLink, Notice } from "@/components/app/ui";
import { exitKnown, hasExited } from "@/lib/flows/exit";
import { bscTx, fmtZec, short } from "@/lib/format";
import { fundBridgeIn, fundingInFlight, ragequitIn } from "@/lib/flows/in";
import {
  acceptLowQuote,
  discardDraftOut,
  ragequitOut,
  resumeDraftDeposit,
  retryOut,
} from "@/lib/flows/out";
import { withTransferLock } from "@/lib/locks";
import { sweepOneTime } from "@/lib/flows/sweep";
import { loadOneTimeKey, loadTransfer, saveTransfer } from "@/lib/transfers";
import { useSession } from "@/lib/session";
import { useSendTx } from "@/lib/use-send-tx";
import { useConnectZcash, useZcashWallet } from "@/lib/zcash";

/** The buttons a transfer needs from its user at its current step, if any. */
export function TransferActions({ t }: { t: Transfer }) {
  const s = useSession();
  const z = useZcashWallet();
  const connectZcash = useConnectZcash();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sweepTo, setSweepTo] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [confirmBack, setConfirmBack] = useState(false);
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

  const doRagequit = () =>
    run(() =>
      t.direction === "out" && s.pool && s.owner
        ? ragequitOut({ vault, pool: s.pool, owner: s.owner }, t as OutTransfer)
        : ragequitIn({ vault }, t as InTransfer),
    );
  const ragequitBlocked = busy || (t.direction === "out" && (!s.pool || !s.owner));

  /** Ragequit while waiting: public, so it asks once more in place. */
  const takeBack = (
    <div className="mt-5">
      {confirmBack ? (
        <>
          <Notice tone="warn">
            This returns the deposit to the wallet that made it, in public. Anyone can link the two;
            nothing about it is private.
          </Notice>
          <div className="mt-3 flex gap-3">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={ragequitBlocked}
              onClick={doRagequit}
            >
              Take it back
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmBack(false)}>
              Keep waiting
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className="text-sm text-dim underline-offset-4 hover:text-fg hover:underline"
          onClick={() => setConfirmBack(true)}
        >
          Don&apos;t want to wait? Take it back publicly
        </button>
      )}
    </div>
  );

  /** The one-time key, for recovering funds without Underpass. */
  const keyReveal = (what: ReactNode) => (
    <details className="mt-5 text-sm text-dim">
      <summary className="cursor-pointer hover:text-fg">One-time key</summary>
      <p className="mt-2">{what}</p>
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
  );

  /** Moving BNB left on a one-time address to an address the user picks. */
  const sweepPanel = (lead: ReactNode) => {
    const pending = Boolean(t.facts.sweepTx);
    return (
      <>
        <Notice tone="warn">{lead}</Notice>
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
        {keyReveal(
          <>
            Anyone with this key controls {short(t.facts.oneTimeBscAddress ?? "")}. Import it into a
            wallet only to recover these funds yourself.
          </>,
        )}
      </>
    );
  };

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
          onClick={() => {
            setBusy(true);
            setErr(null);
            s.resume(t.id)
              .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
              .finally(() => setBusy(false));
          }}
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
        {t.direction === "out" && (t.resumeStep === "holding" || t.resumeStep === "paying_out")
          ? keyReveal(
              <>
                Your ZEC is held on NEAR&apos;s private shard for{" "}
                {short(t.facts.holdAccount ?? t.facts.oneTimeBscAddress ?? "")}. If paying out keeps
                failing, this key lets you withdraw it yourself in any NEAR Intents app that accepts
                an EVM wallet.
              </>,
            )
          : null}
        {needsSweep(t) && (
          <div className="mt-6">
            {sweepPanel("BNB is still on this transfer's one-time address. You can move it out.")}
          </div>
        )}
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
            disabled={busy}
            onClick={() =>
              z.isConnected
                ? run(() => fundBridgeIn({ vault }, t as InTransfer, z))
                : void connectZcash().catch((e: unknown) =>
                    setErr(e instanceof Error ? e.message : String(e)),
                  )
            }
          >
            {busy ? "Confirm in NoirWallet…" : z.isConnected ? "Send ZEC" : "Connect NoirWallet"}
          </button>
        )}
      </>
    );
  } else if (t.direction === "out" && t.step === "quoting" && t.facts.lowQuoteOut) {
    body = (
      <>
        <Notice tone="warn">
          1Click offers {fmtZec(t.facts.lowQuoteOut, 4)} ZEC, below the rate you started with.
          Underpass keeps checking for a better one.
        </Notice>
        <button
          type="button"
          className="btn btn-ghost mt-4"
          disabled={busy}
          onClick={() => run(() => acceptLowQuote(vault, t as OutTransfer))}
        >
          Accept {fmtZec(t.facts.lowQuoteOut, 4)} ZEC
        </button>
      </>
    );
  } else if (t.step === "rejected") {
    body = (
      <>
        <Notice tone="warn">Declined by the ASP. Ragequit returns it publicly.</Notice>
        <button
          type="button"
          className="btn btn-ghost mt-4"
          disabled={ragequitBlocked}
          onClick={doRagequit}
        >
          Ragequit
        </button>
      </>
    );
  } else if (needsSweep(t)) {
    body = sweepPanel(
      <>
        {t.direction === "out" ? "Swap refunded." : "Ragequit done."} Send it to a fresh address.
      </>,
    );
  } else if (t.direction === "in" && t.step === "in_pool" && !hasExited(t)) {
    body = (
      <>
        <Link href={`/app/exit?id=${t.id}`} className="btn btn-primary w-full">
          Exit privately
        </Link>
        {takeBack}
      </>
    );
  } else if (t.step === "awaiting_asp" || (t.direction === "out" && t.step === "gated")) {
    body = takeBack;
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
