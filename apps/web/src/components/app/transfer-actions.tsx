"use client";

import {
  checkExitRecipient,
  needsSweep,
  retryTransfer,
  type InTransfer,
  type OutTransfer,
  type Transfer,
  waitRuleOf,
} from "@underpass/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ErrorNotice, ExtLink, Notice } from "@/components/app/ui";
import { UnlockInline } from "@/components/app/unlock";
import { ZecPay } from "@/components/app/zec-pay";
import { exitKnown, gateFor, hasExited, type GateView } from "@/lib/flows/exit";
import { bscTx, fmtBnb, fmtUsdt, fmtZec, short } from "@/lib/format";
import {
  cancelPayLink,
  fundBridgeIn,
  fundingClosed,
  fundingInFlight,
  markFundingSent,
  ragequitIn,
  setDelivery,
} from "@/lib/flows/in";
import {
  acceptLowQuote,
  canGoFast,
  canSetWait,
  canStopForward,
  canStopQuote,
  discardDraftOut,
  goFast,
  setWait,
  hasWaitingPart,
  ragequitOut,
  resumeDraftDeposit,
  resumeQuoteOut,
  stopForwardOut,
  stopQuoteOut,
  stopStep,
  takeBackSplitRest,
  withdrawOutTo,
} from "@/lib/flows/out";
import { acceptHigherPrice } from "@/lib/flows/group";
import { withTransferLock } from "@/lib/locks";
import { extraOnOneTime, sweepExtra, sweepOneTime, type Extra } from "@/lib/flows/sweep";
import { archiveDraft, loadOneTimeKey, loadTransfer, saveTransfer } from "@/lib/transfers";
import { SplitParts } from "@/components/app/split-parts";
import { WaitChoice } from "@/components/app/wait-choice";
import { GroupPayees } from "@/components/app/group-payees";
import { PocketPanel } from "@/components/app/pocket";
import { PayLinkShare } from "@/components/app/pay-link";
import { useSession } from "@/lib/session";
import { useSendTx } from "@/lib/use-send-tx";
import { useConnectZcash, useShieldedBalance, useZcashWallet } from "@/lib/zcash";
import { useProvingSeconds } from "@/lib/use-proving";

/** The buttons a transfer needs from its user at its current step, if any. */
/** Steps whose work includes a zero-knowledge proof. */
const PROVING_STEPS = new Set<string>(["quoting", "withdrawing", "exiting", "ragequitting"]);

export function TransferActions({ t }: { t: Transfer }) {
  const s = useSession();
  const z = useZcashWallet();
  const connectZcash = useConnectZcash();
  const shielded = useShieldedBalance();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sweepTo, setSweepTo] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [confirmBack, setConfirmBack] = useState(false);
  const [confirmFast, setConfirmFast] = useState(false);
  const [payAnyWallet, setPayAnyWallet] = useState(false);
  const [newTo, setNewTo] = useState<string | null>(null);
  /** Money still on the one-time address that the transfer no longer needs. */
  const [extra, setExtra] = useState<Extra | null>(null);
  const [extraTo, setExtraTo] = useState("");
  const depositTx = t.facts.depositTx;
  const extraSent = t.facts.extraSweepTx;
  useEffect(() => {
    const usdtOut = t.direction === "out" && t.facts.payToken === "USDT" && t.step === "delivered";
    if ((t.direction !== "in" || !depositTx) && !usdtOut) return;
    if (extraSent) return;
    let live = true;
    extraOnOneTime(t).then(
      (x) => live && setExtra(x),
      () => undefined,
    );
    return () => {
      live = false;
    };
    // Read once per deposit: the extra only changes if someone pays the link again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.id, t.step, depositTx, extraSent]);
  const provingSecs = useProvingSeconds();
  /** Stopping a bridge out: back to the depositing wallet, or privately to another one. */
  const [stopMode, setStopMode] = useState<"back" | "other">("back");
  const [stopTo, setStopTo] = useState("");
  const [stopForce, setStopForce] = useState(false);
  /** The pool crowd since this deposit, keyed by the commitment it was read for. */
  const [gateRead, setGateRead] = useState<{ key: string; gate: GateView | null } | null>(null);
  const sweepCheck = sweepTo ? checkExitRecipient(sweepTo, exitKnown(s.transfers, s.owner)) : null;
  const stopCheck = stopTo ? checkExitRecipient(stopTo, exitKnown(s.transfers, s.owner)) : null;
  const commitment = t.facts.noteCommitment;
  /** The step a stop acts from (a failure's or a quote's goes back to it first). */
  const outStop = stopStep(t);
  /** Past the pool check: the note can go privately to another wallet. */
  const pastCheck = outStop === "gated" || outStop === "quoting";
  const wantsGate = confirmBack && stopMode === "other" && pastCheck && !!commitment;
  useEffect(() => {
    if (!wantsGate || !commitment) return;
    let live = true;
    gateFor(commitment, s.transfers, waitRuleOf(t.facts)).then(
      (g) => live && setGateRead({ key: commitment, gate: g }),
      () => live && setGateRead({ key: commitment, gate: null }),
    );
    return () => {
      live = false;
    };
    // The crowd is read once when the panel opens; the transfer list changing doesn't move it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsGate, commitment]);
  /** undefined while loading; null if the pool couldn't be read. */
  const stopGate = gateRead && gateRead.key === commitment ? gateRead.gate : undefined;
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
        throw new Error("Changed in another tab. Retry.");
      }
      return f();
    })
      .then((n) => s.upsert(n))
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };
  /** For a flow function that takes the transfer's lock itself: the lock is not re-entrant. */
  const runLocked = (f: () => Promise<Transfer>) => {
    setBusy(true);
    setErr(null);
    setInfo(null);
    f()
      .then((n) => s.upsert(n))
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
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

  /**
   * A reload reopens the vault but not the pool account, and these actions need it. Without a
   * way to sign here, their buttons just stay off.
   */
  const askSign =
    t.direction === "out" &&
    !s.pool &&
    !s.live[t.id]?.sign &&
    (confirmBack || t.step === "draft" || t.step === "rejected");

  /**
   * Stopping a bridge out while it waits. Back to the depositing wallet is a ragequit:
   * available any time, public. Another wallet is a private withdrawal through the relayer,
   * which needs the ASP's approval and is easy to pair with the deposit while the crowd is
   * small.
   */
  const gateOpen = stopGate?.ready ?? false;
  const stopBlocked =
    busy ||
    !s.pool ||
    !s.owner ||
    (stopMode === "other" &&
      (!pastCheck || !stopCheck?.ok || stopGate === undefined || (!gateOpen && !stopForce)));
  const doStop = () => {
    if (stopMode === "back") {
      doRagequit();
      return;
    }
    if (!s.pool || !s.owner) return;
    const ctx = { vault, pool: s.pool, owner: s.owner };
    run(() => withdrawOutTo(ctx, t as OutTransfer, stopTo.trim(), { force: !gateOpen }));
  };
  /** Give up the rest of the anonymity gate: go once the ASP approves. */
  const fastOut = t.facts.fastMode ? (
    <p className="text-sm text-accent-ink">Fast</p>
  ) : !canGoFast(t) ? null : confirmFast ? (
    <div className="space-y-3">
      <Notice tone="warn">Less private</Notice>
      <div className="flex gap-2">
        <button
          type="button"
          className="btn btn-primary flex-1"
          disabled={busy}
          onClick={() => run(() => goFast(vault, t as OutTransfer))}
        >
          Go fast
        </button>
        <button
          type="button"
          className="btn btn-ghost flex-1"
          disabled={busy}
          onClick={() => setConfirmFast(false)}
        >
          Cancel
        </button>
      </div>
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      {canSetWait(t) && (
        <span className="flex items-center gap-3 text-sm text-dim">
          Deposits
          <WaitChoice
            value={waitRuleOf(t.facts).minLaterDeposits}
            disabled={busy}
            onChange={(n) => run(() => setWait(vault, t, n))}
          />
        </span>
      )}
      <button
        type="button"
        className="text-sm text-accent-ink underline-offset-4 hover:underline"
        onClick={() => setConfirmFast(true)}
      >
        Go fast
      </button>
    </div>
  );
  /** What this transfer moves on BNB Chain: BNB, or USDT for a bridge out paid in USDT. */
  const token = t.facts.payToken ?? "BNB";

  const stopOut = (
    <div className="mt-5">
      {confirmBack ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Address">
            {(
              [
                ["back", "Same wallet"],
                ["other", "Other wallet"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={stopMode === mode}
                className={`rounded-lg border px-3 py-2 text-sm ${
                  stopMode === mode ? "border-accent-ink text-fg" : "border-line text-dim"
                }`}
                onClick={() => setStopMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>
          {stopMode === "back" ? (
            <Notice tone="warn">Public{token === "USDT" ? " · ppUSDT" : ""}</Notice>
          ) : !pastCheck ? (
            <Notice tone="warn">After the pool check</Notice>
          ) : (
            <>
              <input
                className="field mt-2 text-sm"
                placeholder="0x…"
                value={stopTo}
                onChange={(e) => setStopTo(e.target.value)}
                spellCheck={false}
                autoComplete="off"
              />
              {stopCheck && !stopCheck.ok && <p className="text-sm text-bad">{stopCheck.reason}</p>}
              {stopCheck?.ok && stopCheck.warning && (
                <p className="text-sm text-dim">{stopCheck.warning}</p>
              )}
              {stopGate === undefined ? (
                <p className="text-sm text-dim">One moment…</p>
              ) : !gateOpen ? (
                <label className="flex items-start gap-2 text-sm text-accent-ink">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={stopForce}
                    onChange={(e) => setStopForce(e.target.checked)}
                  />
                  {stopGate
                    ? `Crowd ${String(stopGate.laterDeposits)}. Easy to link. Withdraw anyway.`
                    : "Crowd unknown. Withdraw anyway."}
                </label>
              ) : null}
            </>
          )}
          <div className="flex gap-3">
            <button type="button" className="btn btn-ghost" disabled={stopBlocked} onClick={doStop}>
              {`Withdraw ${token}`}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmBack(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="text-sm text-dim underline-offset-4 hover:text-fg hover:underline"
          onClick={() => setConfirmBack(true)}
        >
          Withdraw
        </button>
      )}
    </div>
  );

  /** A split with parts still to go: what is left can go privately to a wallet instead. */
  const restOut = (
    <div className="mt-5">
      {confirmBack ? (
        <div className="space-y-3">
          <input
            className="field text-sm"
            placeholder="0x…"
            value={stopTo}
            onChange={(e) => setStopTo(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          {stopCheck && !stopCheck.ok && <p className="text-sm text-bad">{stopCheck.reason}</p>}
          {stopCheck?.ok && stopCheck.warning && (
            <p className="text-sm text-dim">{stopCheck.warning}</p>
          )}
          <p className="text-sm text-dim">Cancels unsent parts</p>
          <div className="flex gap-3">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy || !s.pool || !s.owner || !stopCheck?.ok}
              onClick={() =>
                s.pool &&
                s.owner &&
                run(() =>
                  withdrawOutTo(
                    {
                      vault,
                      pool: s.pool as NonNullable<typeof s.pool>,
                      owner: s.owner as NonNullable<typeof s.owner>,
                    },
                    t as OutTransfer,
                    stopTo.trim(),
                  ),
                )
              }
            >
              Withdraw the rest
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmBack(false)}>
              Continue
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="text-sm text-dim underline-offset-4 hover:text-fg hover:underline"
          onClick={() => setConfirmBack(true)}
        >
          Withdraw the rest
        </button>
      )}
    </div>
  );

  /** Ragequit while waiting: public, so it asks once more in place. */
  const takeBack = (
    <div className="mt-5">
      {confirmBack ? (
        <>
          <Notice tone="warn">Public. Links to your wallet.</Notice>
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
              Cancel
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className="text-sm text-dim underline-offset-4 hover:text-fg hover:underline"
          onClick={() => setConfirmBack(true)}
        >
          Take it back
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
            void loadOneTimeKey(vault, t.id).then((k) => setRevealed(k?.privateKey ?? "No key"))
          }
        >
          Show key
        </button>
      )}
    </details>
  );

  /** Moving BNB (or USDT) left on a one-time address to an address the user picks. */
  const sweepPanel = (lead: ReactNode) => {
    const pending = Boolean(t.facts.sweepTx);
    return (
      <>
        <Notice tone="warn">{lead}</Notice>
        {pending ? (
          <p className="mt-4 text-sm text-dim">
            Sent to <span className="font-mono">{short(t.facts.sweepRecipient ?? "")}</span>.{" "}
            <ExtLink href={bscTx(t.facts.sweepTx ?? "")}>Transaction</ExtLink>
          </p>
        ) : (
          <>
            <label className="mt-4 block text-sm">
              <span className="text-dim">Address</span>
              <input
                value={sweepTo}
                onChange={(e) => setSweepTo(e.target.value.trim())}
                placeholder="0x…"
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
              if (r.status === "pending") setInfo("Pending");
              return r.transfer;
            })
          }
        >
          {pending ? "Check" : `Recover ${token}`}
        </button>
        {/* A way out that doesn't depend on Underpass: import the key into any wallet. */}
        {keyReveal(<>{short(t.facts.oneTimeBscAddress ?? "")} · keep secret</>)}
      </>
    );
  };

  let body: ReactNode = null;
  if (s.paused.has(t.id)) {
    body = (
      <>
        <Notice tone="warn">Paused. Resume in one browser only.</Notice>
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
          Resume
        </button>
      </>
    );
  } else if (t.step === "failed") {
    body = (
      <>
        <ErrorNotice error={new Error(t.error ?? "")} />
        {t.facts.sweepTx ? (
          // Going on would spend what the recovery is moving: check the recovery instead.
          <p className="mt-4 text-sm text-dim">Recovery sent</p>
        ) : (
          <button
            type="button"
            className="btn btn-ghost mt-4"
            disabled={busy}
            onClick={() =>
              run(async () => {
                // A held payout, either way, gets a fresh set of attempts.
                const n = retryTransfer(t);
                await saveTransfer(vault, n);
                return n;
              })
            }
          >
            Retry
          </button>
        )}
        {t.resumeStep === "pocket" || t.resumeStep === "paying_group"
          ? keyReveal(<>NEAR Intents · {short(t.facts.holdAccount ?? "")} · keep secret</>)
          : null}
        {outStop === "splitting" ? takeBack : outStop ? stopOut : null}
        {t.resumeStep === "holding" || t.resumeStep === "paying_out"
          ? keyReveal(
              <>
                NEAR Intents · {short(t.facts.holdAccount ?? t.facts.oneTimeBscAddress ?? "")} ·
                keep secret
              </>,
            )
          : null}
        {needsSweep(t) && <div className="mt-6">{sweepPanel(`${token} to recover`)}</div>}
      </>
    );
  } else if (t.direction === "out" && t.step === "draft") {
    body = (
      <>
        <Notice tone="warn">Deposit not seen</Notice>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !s.pool || !sendTx || !s.owner}
            onClick={() =>
              run(async () => {
                if (!s.pool || !sendTx || !s.owner) throw new Error("Unlock first.");
                return resumeDraftDeposit(
                  { vault, pool: s.pool, owner: s.owner },
                  t as OutTransfer,
                  sendTx,
                );
              })
            }
          >
            Check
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
                .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
                .finally(() => setBusy(false));
            }}
          >
            Discard
          </button>
        </div>
      </>
    );
  } else if (t.direction === "in" && t.step === "draft") {
    body = (
      <>
        <Notice tone="warn">
          {t.facts.fundingRequestedAt !== undefined
            ? "Expired. Late ZEC is refunded."
            : "Expired. Nothing sent."}
        </Notice>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link className="btn btn-primary" href="/app/keep?dir=in">
            Restart
          </Link>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setErr(null);
              withTransferLock(t.id, () => archiveDraft(vault, t))
                .then(async () => {
                  await s.refresh();
                  router.push("/app/activity");
                })
                .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
                .finally(() => setBusy(false));
            }}
          >
            Discard
          </button>
        </div>
      </>
    );
  } else if (t.direction === "in" && t.step === "paid" && t.facts.groupLeft) {
    body = keyReveal(
      <>
        {fmtZec(t.facts.groupLeft, 8)} left · NEAR Intents · {short(t.facts.holdAccount ?? "")} ·
        keep secret
      </>,
    );
  } else if (t.direction === "in" && t.step === "requested" && t.facts.pocketOf) {
    body = (
      <p className="text-sm text-dim">
        <Link
          className="underline underline-offset-4 hover:text-fg"
          href={`/app/transfer?id=${t.facts.pocketOf}`}
        >
          Pocket
        </Link>
      </p>
    );
  } else if (t.direction === "in" && t.step === "requested") {
    body = (
      <>
        <PayLinkShare t={t as InTransfer} />
        <button
          type="button"
          className="btn btn-ghost mt-4"
          disabled={busy}
          onClick={() => runLocked(() => cancelPayLink({ vault }, t.id))}
        >
          Cancel link
        </button>
      </>
    );
  } else if (t.direction === "in" && t.step === "funding") {
    const deadline = t.facts.oneClickDeadline ? new Date(t.facts.oneClickDeadline) : null;
    body = (
      <>
        <p className="text-sm text-dim">
          <span className="font-mono text-fg">{fmtZec(t.facts.amountIn, 8)}</span>
          {deadline
            ? ` · by ${deadline.toLocaleString([], { dateStyle: "short", timeStyle: "short" })}`
            : ""}
        </p>
        {t.facts.incompleteDeposit ? (
          <p className="mt-4 text-sm text-accent-ink">
            Underpaid. It is refunded. Don&apos;t pay again.
          </p>
        ) : fundingInFlight(t as InTransfer) && !busy ? (
          <p className="mt-4 text-sm text-dim">Waiting. Don&apos;t pay again.</p>
        ) : fundingClosed(t as InTransfer) && !busy ? (
          <p className="mt-4 text-sm text-dim">Expiring. Don&apos;t pay.</p>
        ) : z.isConnected && !payAnyWallet ? (
          <>
            <button
              type="button"
              className="btn btn-primary mt-4 w-full"
              disabled={busy}
              onClick={() =>
                run(() =>
                  fundBridgeIn({ vault }, t as InTransfer, {
                    shieldedAddress: z.shieldedAddress,
                    transparentAddress: z.transparentAddress,
                    shieldedBalance: shielded,
                    chainId: z.chainId,
                    signAndSendTransaction: (tx) => z.signAndSendTransaction(tx),
                  }),
                )
              }
            >
              {busy ? "Confirm…" : "Pay"}
            </button>
            {shielded !== null && (
              <p className="mt-2 text-center font-mono text-xs text-faint">
                Balance {shielded} ZEC
              </p>
            )}
            <button
              type="button"
              className="mt-3 text-sm text-faint underline-offset-4 hover:text-dim hover:underline disabled:opacity-40"
              disabled={busy}
              onClick={() => setPayAnyWallet(true)}
            >
              Other wallet
            </button>
          </>
        ) : (
          <>
            {t.facts.oneClickDepositAddress && t.facts.amountIn && (
              <ZecPay address={t.facts.oneClickDepositAddress} zats={BigInt(t.facts.amountIn)} />
            )}
            <button
              type="button"
              className="btn btn-primary mt-4 w-full"
              disabled={busy}
              onClick={() => run(() => markFundingSent({ vault }, t as InTransfer))}
            >
              Sent
            </button>
            {z.isConnected ? (
              <button
                type="button"
                className="mt-3 text-sm text-faint underline-offset-4 hover:text-dim hover:underline"
                disabled={busy}
                onClick={() => setPayAnyWallet(false)}
              >
                NoirWallet
              </button>
            ) : (
              <button
                type="button"
                className="mt-3 text-sm text-faint underline-offset-4 hover:text-dim hover:underline"
                onClick={() =>
                  void connectZcash().catch((e: unknown) =>
                    setErr(e instanceof Error ? e.message : String(e)),
                  )
                }
              >
                Connect NoirWallet
              </button>
            )}
          </>
        )}
      </>
    );
  } else if (
    t.direction === "out" &&
    (t.step === "quoting" || (t.step === "swapping" && !t.facts.forwardTx)) &&
    t.facts.lowQuoteOut
  ) {
    body = (
      <>
        <Notice tone="warn">Lower rate: {fmtZec(t.facts.lowQuoteOut, 4)}</Notice>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => run(() => acceptLowQuote(vault, t as OutTransfer))}
          >
            Accept
          </button>
          {canStopQuote(t) && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => run(() => stopQuoteOut(vault, t as OutTransfer))}
            >
              Stop
            </button>
          )}
          {canStopForward(t) && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => run(() => stopForwardOut(vault, t as OutTransfer))}
            >
              Stop
            </button>
          )}
        </div>
        {t.step === "quoting" && t.facts.splitOf ? (
          <p className="mt-4 text-sm text-dim">
            <Link
              className="underline underline-offset-4 hover:text-fg"
              href={`/app/transfer?id=${t.facts.splitOf}`}
            >
              Stop the split
            </Link>
          </p>
        ) : t.step === "quoting" ? (
          stopOut
        ) : null}
      </>
    );
  } else if (t.step === "rejected") {
    body = (
      <>
        <Notice tone="warn">Declined. Returns publicly.</Notice>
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
    body = sweepPanel(t.step === "cancelled" ? <>Cancelled</> : <>Refunded</>);
  } else if (
    t.direction === "in" &&
    t.step === "in_pool" &&
    !hasExited(t) &&
    t.facts.deliverTo &&
    t.facts.exitStartedAt === undefined
  ) {
    const to = t.facts.deliverTo;
    body = (
      <>
        <p className="text-sm text-dim">
          Delivers{t.facts.deliverToken === "USDT" ? " as USDT" : ""} to{" "}
          <span className="font-mono text-fg">{short(to)}</span>
        </p>
        {canSetWait(t) && (
          <p className="mt-4 flex items-center gap-3 text-sm text-dim">
            Deposits
            <WaitChoice
              value={waitRuleOf(t.facts).minLaterDeposits}
              disabled={busy}
              onChange={(n) => run(() => setWait(vault, t, n))}
            />
          </p>
        )}
        {newTo === null ? (
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => setNewTo("")}
            >
              Change address
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => run(() => setDelivery({ vault }, t as InTransfer, null))}
            >
              Cancel
            </button>
          </div>
        ) : (
          <form
            className="mt-4 grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const value = newTo.trim();
              run(async () => {
                const n = await setDelivery({ vault }, t as InTransfer, value);
                setNewTo(null);
                return n;
              });
            }}
          >
            <label className="grid gap-1.5 text-xs text-faint">
              Address
              <input
                className="field font-mono text-sm"
                value={newTo}
                onChange={(e) => setNewTo(e.target.value)}
                placeholder="0x…"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <div className="flex gap-3">
              <button type="submit" className="btn btn-primary" disabled={busy || !newTo.trim()}>
                Save
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setNewTo(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {takeBack}
      </>
    );
  } else if (t.direction === "in" && t.step === "in_pool" && !hasExited(t)) {
    body = (
      <>
        <Link href={`/app/exit?id=${t.id}`} className="btn btn-primary w-full">
          Withdraw
        </Link>
        {takeBack}
      </>
    );
  } else if (t.direction === "out" && (t.step === "splitting" || t.step === "split")) {
    const rest = t.facts.splitRest;
    body = (
      <>
        <SplitParts t={t} />
        {t.step === "splitting" && t.facts.quoteStopped && (
          <>
            <Notice tone="warn">Stopped</Notice>
            <button
              type="button"
              className="btn btn-ghost mt-4"
              disabled={busy}
              onClick={() => run(() => resumeQuoteOut(vault, t as OutTransfer))}
            >
              Continue
            </button>
          </>
        )}
        {t.step === "splitting" &&
          ((t.facts.splitPlan?.length ?? 0) > 0 || hasWaitingPart(t, s.transfers)) && (
            <>
              {restOut}
              {takeBack}
            </>
          )}
        {t.step === "split" && rest && (
          <div className="mt-5">
            {t.facts.splitRestTx ? (
              <p className="text-sm text-dim">
                Returned {fmtBnb(rest, 6)}{" "}
                <ExtLink href={bscTx(t.facts.splitRestTx)}>Transaction</ExtLink>
              </p>
            ) : (
              <>
                <p className="text-sm text-dim">Left {fmtBnb(rest, 6)}</p>
                {confirmBack ? (
                  <>
                    <Notice tone="warn">Public. Links to your wallet.</Notice>
                    <div className="mt-3 flex gap-3">
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={busy || !s.pool || !s.owner}
                        onClick={() =>
                          s.pool &&
                          s.owner &&
                          run(() =>
                            takeBackSplitRest(
                              {
                                vault,
                                pool: s.pool as NonNullable<typeof s.pool>,
                                owner: s.owner as NonNullable<typeof s.owner>,
                              },
                              t as OutTransfer,
                            ),
                          )
                        }
                      >
                        Take back the rest
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setConfirmBack(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="mt-2 text-sm text-dim underline-offset-4 hover:text-fg hover:underline"
                    onClick={() => setConfirmBack(true)}
                  >
                    Take back the rest
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </>
    );
  } else if (t.direction === "out" && t.step === "gated" && t.facts.quoteStopped) {
    body = (
      <>
        <Notice tone="warn">Stopped</Notice>
        <button
          type="button"
          className="btn btn-ghost mt-4"
          disabled={busy}
          onClick={() => run(() => resumeQuoteOut(vault, t as OutTransfer))}
        >
          Continue
        </button>
        {stopOut}
      </>
    );
  } else if (
    t.direction === "out" &&
    !t.facts.splitOf &&
    (t.step === "awaiting_asp" || t.step === "gated" || t.step === "quoting")
  ) {
    body = (
      <>
        {t.step !== "quoting" && fastOut}
        {stopOut}
      </>
    );
  } else if (t.step === "awaiting_asp") {
    body = takeBack;
  } else if (t.step === "swept" || (t.step === "refunded" && t.facts.oneTimeBscAddress)) {
    // Recovered, or refunded: the one-time key stays available for anything sent there later.
    body = (
      <>
        {t.step === "swept" && t.facts.sweepTx && (
          <p className="text-sm text-dim">
            Recovered to <span className="font-mono">{short(t.facts.sweepRecipient ?? "")}</span>.{" "}
            <ExtLink href={bscTx(t.facts.sweepTx)}>Transaction</ExtLink>
          </p>
        )}
        {keyReveal(<>{short(t.facts.oneTimeBscAddress ?? "")} · keep secret</>)}
      </>
    );
  } else if (t.direction === "out" && t.step === "withdrawn") {
    body = (
      <p className="text-sm text-dim">
        Withdrawn to {short(t.facts.exitRecipient ?? "")}
        {t.facts.exitTx ? (
          <>
            {" · "}
            <ExtLink href={bscTx(t.facts.exitTx)}>transaction</ExtLink>
          </>
        ) : null}
      </p>
    );
  }
  // A proof takes from seconds to a minute or two on a phone; show that it is working.
  const provingNote =
    provingSecs !== null && (busy || PROVING_STEPS.has(t.step)) ? (
      <p role="status" className="mb-4 flex items-center gap-2 text-sm text-accent-ink">
        <span aria-hidden className="size-2 animate-pulse-dot rounded-full bg-accent-ink" />
        Proving… {provingSecs}s
      </p>
    ) : null;
  const costNow = t.facts.groupCostNow;
  const higherPrice =
    t.direction === "in" && t.facts.group && !t.facts.pocket && costNow ? (
      <div className="mt-6">
        <Notice tone="warn">New price: {fmtZec(costNow.amountIn, 8)}</Notice>
        <button
          type="button"
          className="btn btn-ghost mt-3"
          disabled={busy}
          onClick={() =>
            runLocked(() => acceptHigherPrice({ vault }, t.id, costNow.index, costNow.amountIn))
          }
        >
          Accept
        </button>
      </div>
    ) : null;
  const payees =
    t.direction === "in" && t.facts.pocket ? (
      <PocketPanel t={t as InTransfer} vault={vault} onChange={s.upsert} />
    ) : t.direction === "in" && t.facts.group ? (
      <GroupPayees t={t as InTransfer} vault={vault} onChange={s.upsert} />
    ) : null;
  const extraCheck = extraTo ? checkExitRecipient(extraTo, exitKnown(s.transfers, s.owner)) : null;
  const extraPanel =
    extra || extraSent ? (
      <div className="mt-6">
        <Notice tone="warn">
          {extraSent ? (
            <>
              Sent to {short(t.facts.sweepRecipient ?? "")}.{" "}
              <ExtLink href={bscTx(extraSent)}>Transaction</ExtLink>
            </>
          ) : (
            <>
              {extra?.token === "USDT"
                ? `Left ${fmtUsdt(extra.amount)}`
                : `Left ${fmtBnb(extra?.amount, 6)}`}
            </>
          )}
        </Notice>
        {!extraSent && (
          <>
            <input
              aria-label={"Address"}
              value={extraTo}
              onChange={(e) => setExtraTo(e.target.value.trim())}
              placeholder="0x…"
              spellCheck={false}
              className="mt-3 w-full rounded-xl border border-line bg-transparent px-4 py-3 font-mono text-sm outline-none focus:border-line-strong"
            />
            {extraCheck && !extraCheck.ok && (
              <p className="mt-2 text-sm text-bad">{extraCheck.reason}</p>
            )}
            <button
              type="button"
              className="btn btn-ghost mt-3"
              disabled={busy || !extraCheck?.ok}
              onClick={() => run(() => sweepExtra(vault, t, extraTo))}
            >
              Recover
            </button>
          </>
        )}
      </div>
    ) : null;
  if (!body && !provingNote && !payees && !extraPanel && !higherPrice) return null;
  return (
    <div className="mt-8 border-t border-line pt-6">
      {provingNote}
      {body}
      {askSign && (
        <div className="mt-4">
          <UnlockInline label="Sign" primary />
        </div>
      )}
      {higherPrice}
      {payees}
      {extraPanel}
      {info && <p className="mt-3 text-sm text-dim">{info}</p>}
      {err && (
        <div className="mt-3">
          <ErrorNotice error={new Error(err)} />
        </div>
      )}
    </div>
  );
}
