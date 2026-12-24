"use client";

import {
  ANONYMITY_GATE_DEFAULTS,
  checkExitRecipient,
  needsSweep,
  retryTransfer,
  type InTransfer,
  type OutTransfer,
  type Transfer,
} from "@underpass/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ErrorNotice, ExtLink, Notice } from "@/components/app/ui";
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
  canStopForward,
  canStopQuote,
  discardDraftOut,
  goFast,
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
import { GroupPayees } from "@/components/app/group-payees";
import { PocketPanel } from "@/components/app/pocket";
import { PayLinkShare } from "@/components/app/pay-link";
import { useSession } from "@/lib/session";
import { useSendTx } from "@/lib/use-send-tx";
import { useConnectZcash, useShieldedBalance, useZcashWallet } from "@/lib/zcash";
import { useProvingSeconds } from "@/lib/use-proving";
import { Roll } from "@/components/landing/roll";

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
    gateFor(commitment, s.transfers).then(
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
        throw new Error("This transfer moved on in another tab. Check its new state, then retry.");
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
    <p className="text-sm text-ember-light">Fast: goes once the pool check passes.</p>
  ) : !canGoFast(t) ? null : confirmFast ? (
    <div className="space-y-3">
      <Notice tone="warn">
        Skips the wait for {ANONYMITY_GATE_DEFAULTS.minLaterDeposits} later deposits and{" "}
        {ANONYMITY_GATE_DEFAULTS.minAgeSeconds / 3600} h. Fewer deposits to hide among.
      </Notice>
      <div className="flex gap-2">
        <button
          type="button"
          className="btn btn-primary flex-1"
          disabled={busy}
          onClick={() => run(() => goFast(vault, t as OutTransfer))}
        >
          <Roll>Go fast</Roll>
        </button>
        <button
          type="button"
          className="btn btn-ghost flex-1"
          disabled={busy}
          onClick={() => setConfirmFast(false)}
        >
          <Roll>Keep waiting</Roll>
        </button>
      </div>
    </div>
  ) : (
    <button
      type="button"
      className="text-sm text-ember-light underline-offset-4 hover:underline"
      onClick={() => setConfirmFast(true)}
    >
      Go once the ASP approves →
    </button>
  );
  /** What this transfer moves on BNB Chain: BNB, or USDT for a bridge out paid in USDT. */
  const token = t.facts.payToken ?? "BNB";

  const stopOut = (
    <div className="mt-5">
      {confirmBack ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Withdraw to">
            {(
              [
                ["back", "Wallet I deposited from"],
                ["other", "Another wallet"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={stopMode === mode}
                className={`rounded-lg border px-3 py-2 text-sm ${
                  stopMode === mode ? "border-ember-light text-fg" : "border-line text-dim"
                }`}
                onClick={() => setStopMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>
          {stopMode === "back" ? (
            <Notice tone="warn">
              Public: anyone can link it to your deposit.
              {token === "USDT" ? " It comes back as ppUSDT, the pool's USDT share." : ""}
            </Notice>
          ) : !pastCheck ? (
            <Notice tone="warn">Available once the pool check approves your deposit.</Notice>
          ) : (
            <>
              <input
                className="field mt-2 text-sm"
                placeholder="0x… BNB Chain address"
                value={stopTo}
                onChange={(e) => setStopTo(e.target.value)}
                spellCheck={false}
                autoComplete="off"
              />
              {stopCheck && !stopCheck.ok && <p className="text-sm text-bad">{stopCheck.reason}</p>}
              {stopCheck?.ok && stopCheck.warning && (
                <p className="text-sm text-dim">{stopCheck.warning}</p>
              )}
              <p className="text-sm text-dim">Private, through the relayer. Relayer fee applies.</p>
              {stopGate === undefined ? (
                <p className="text-sm text-dim">Checking the pool…</p>
              ) : !gateOpen ? (
                <label className="flex items-start gap-2 text-sm text-ember-light">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={stopForce}
                    onChange={(e) => setStopForce(e.target.checked)}
                  />
                  {stopGate
                    ? `Only ${String(stopGate.laterDeposits)} deposit${stopGate.laterDeposits === 1 ? "" : "s"} since yours. Easy to pair. Withdraw anyway.`
                    : "Crowd unknown. Withdraw anyway."}
                </label>
              ) : null}
            </>
          )}
          <div className="flex gap-3">
            <button type="button" className="btn btn-ghost" disabled={stopBlocked} onClick={doStop}>
              <Roll>{`Withdraw ${token}`}</Roll>
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmBack(false)}>
              <Roll>Keep waiting</Roll>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="text-sm text-dim underline-offset-4 hover:text-fg hover:underline"
          onClick={() => setConfirmBack(true)}
        >
          Changed your mind? Withdraw your {token}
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
            placeholder="0x… BNB Chain address"
            value={stopTo}
            onChange={(e) => setStopTo(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          {stopCheck && !stopCheck.ok && <p className="text-sm text-bad">{stopCheck.reason}</p>}
          {stopCheck?.ok && stopCheck.warning && (
            <p className="text-sm text-dim">{stopCheck.warning}</p>
          )}
          <p className="text-sm text-dim">
            Private, through the relayer. The parts not sent yet are cancelled.
          </p>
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
              <Roll>Withdraw the rest</Roll>
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmBack(false)}>
              <Roll>Keep sending</Roll>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="text-sm text-dim underline-offset-4 hover:text-fg hover:underline"
          onClick={() => setConfirmBack(true)}
        >
          Withdraw the rest to a wallet instead
        </button>
      )}
    </div>
  );

  /** Ragequit while waiting: public, so it asks once more in place. */
  const takeBack = (
    <div className="mt-5">
      {confirmBack ? (
        <>
          <Notice tone="warn">Public: anyone can link this back to your wallet.</Notice>
          <div className="mt-3 flex gap-3">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={ragequitBlocked}
              onClick={doRagequit}
            >
              <Roll>Take it back</Roll>
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmBack(false)}>
              <Roll>Keep waiting</Roll>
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
          <Roll>Show key</Roll>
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
          <Roll>{pending ? "Check recovery" : `Recover ${token}`}</Roll>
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
        <Notice tone="warn">Restored and paused. Resume only if no other browser runs it.</Notice>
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
          <Roll>Resume in this browser</Roll>
        </button>
      </>
    );
  } else if (t.step === "failed") {
    body = (
      <>
        <ErrorNotice error={new Error(t.error ?? "")} />
        {t.facts.sweepTx ? (
          // Going on would spend what the recovery is moving: check the recovery instead.
          <p className="mt-4 text-sm text-dim">A recovery was sent. Check it below.</p>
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
            <Roll>Try again</Roll>
          </button>
        )}
        {t.resumeStep === "pocket" || t.resumeStep === "paying_group"
          ? keyReveal(
              <>
                The ZEC still in the private account {short(t.facts.holdAccount ?? "")} is
                controlled by this key. Cancel a payment below, or try again; if paying keeps
                failing, the key lets you withdraw it in any NEAR Intents app that accepts an EVM
                wallet.
              </>,
            )
          : null}
        {outStop === "splitting" ? takeBack : outStop ? stopOut : null}
        {t.resumeStep === "holding" || t.resumeStep === "paying_out"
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
            {sweepPanel(
              `${token} is still on this transfer's one-time address. You can move it out.`,
            )}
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
            <Roll>Check deposit</Roll>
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
            <Roll>Discard</Roll>
          </button>
        </div>
      </>
    );
  } else if (t.direction === "in" && t.step === "draft") {
    body = (
      <>
        <Notice tone="warn">
          {t.facts.fundingRequestedAt !== undefined
            ? "1Click saw no ZEC before the quote ended. ZEC that arrives late goes back to your refund address."
            : "The quote expired before any ZEC arrived. Nothing was sent."}
        </Notice>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link className="btn btn-primary" href="/app/keep?dir=in">
            <Roll>Start again</Roll>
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
            <Roll>Discard</Roll>
          </button>
        </div>
      </>
    );
  } else if (t.direction === "in" && t.step === "paid" && t.facts.groupLeft) {
    body = keyReveal(
      <>
        {fmtZec(t.facts.groupLeft, 8)} ZEC stayed in the private account{" "}
        {short(t.facts.holdAccount ?? "")}: too little to send back. This key withdraws it in any
        NEAR Intents app that accepts an EVM wallet.
      </>,
    );
  } else if (t.direction === "in" && t.step === "requested" && t.facts.pocketOf) {
    body = (
      <p className="text-sm text-dim">
        Your Pocket pays this into the pool.{" "}
        <Link
          className="underline underline-offset-4 hover:text-fg"
          href={`/app/transfer?id=${t.facts.pocketOf}`}
        >
          Open the Pocket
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
          <Roll>Cancel link</Roll>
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
          <p className="mt-4 text-sm text-ember-light">
            Underpaid: 1Click refunds it after the deadline. Don&apos;t pay again.
          </p>
        ) : fundingInFlight(t as InTransfer) && !busy ? (
          <p className="mt-4 text-sm text-dim">
            Looking for your ZEC at 1Click. Don&apos;t pay again.
          </p>
        ) : fundingClosed(t as InTransfer) && !busy ? (
          <p className="mt-4 text-sm text-dim">
            The quote ends too soon to pay. Underpass checks 1Click once more, then you can start
            again.
          </p>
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
              <Roll>{busy ? "Confirm in NoirWallet…" : "Send ZEC"}</Roll>
            </button>
            {shielded !== null && (
              <p className="mt-2 text-center font-mono text-xs text-faint">
                Shielded balance {shielded} ZEC
              </p>
            )}
            <button
              type="button"
              className="mt-3 text-sm text-faint underline-offset-4 hover:text-dim hover:underline disabled:opacity-40"
              disabled={busy}
              onClick={() => setPayAnyWallet(true)}
            >
              Pay from another Zcash wallet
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
              <Roll>I&apos;ve sent it</Roll>
            </button>
            {z.isConnected ? (
              <button
                type="button"
                className="mt-3 text-sm text-faint underline-offset-4 hover:text-dim hover:underline"
                disabled={busy}
                onClick={() => setPayAnyWallet(false)}
              >
                Pay with NoirWallet instead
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
                Or connect NoirWallet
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
        <Notice tone="warn">
          1Click offers {fmtZec(t.facts.lowQuoteOut, 4)} ZEC, below the rate you started with.
          Underpass keeps checking for a better one.
        </Notice>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => run(() => acceptLowQuote(vault, t as OutTransfer))}
          >
            <Roll>{`Accept ${fmtZec(t.facts.lowQuoteOut, 4)} ZEC`}</Roll>
          </button>
          {canStopQuote(t) && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => run(() => stopQuoteOut(vault, t as OutTransfer))}
            >
              <Roll>Stop waiting</Roll>
            </button>
          )}
          {canStopForward(t) && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => run(() => stopForwardOut(vault, t as OutTransfer))}
            >
              <Roll>Stop and recover</Roll>
            </button>
          )}
        </div>
        {t.step === "quoting" && t.facts.splitOf ? (
          <p className="mt-4 text-sm text-dim">
            Nothing has left the pool for this part.{" "}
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
        <Notice tone="warn">Declined by the pool check. Ragequit returns it publicly.</Notice>
        <button
          type="button"
          className="btn btn-ghost mt-4"
          disabled={ragequitBlocked}
          onClick={doRagequit}
        >
          <Roll>Ragequit</Roll>
        </button>
      </>
    );
  } else if (needsSweep(t)) {
    body = sweepPanel(
      t.step === "cancelled" ? (
        <>Link cancelled. If someone pays it anyway, the BNB lands here and you can move it out.</>
      ) : (
        <>
          {t.direction === "out" ? "Swap refunded." : "Ragequit done."} Send it to a fresh address.
        </>
      ),
    );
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
          <span className="font-mono text-fg">{short(to)}</span> when ready.
        </p>
        {newTo === null ? (
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => setNewTo("")}
            >
              <Roll>Change address</Roll>
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => run(() => setDelivery({ vault }, t as InTransfer, null))}
            >
              <Roll>Cancel delivery</Roll>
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
              New BNB Chain address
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
                <Roll>Save</Roll>
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setNewTo(null)}>
                <Roll>{`Keep ${short(to)}`}</Roll>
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
          <Roll>Exit privately</Roll>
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
            <Notice tone="warn">Stopped. The rest waits in the pool.</Notice>
            <button
              type="button"
              className="btn btn-ghost mt-4"
              disabled={busy}
              onClick={() => run(() => resumeQuoteOut(vault, t as OutTransfer))}
            >
              <Roll>Keep sending</Roll>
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
                The rest, {fmtBnb(rest, 6)} BNB, went back to your wallet.{" "}
                <ExtLink href={bscTx(t.facts.splitRestTx)}>View transaction</ExtLink>
              </p>
            ) : (
              <>
                <p className="text-sm text-dim">
                  {fmtBnb(rest, 6)} BNB is left in the pool, too little to withdraw.
                </p>
                {confirmBack ? (
                  <>
                    <Notice tone="warn">Public: anyone can link this back to your wallet.</Notice>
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
                        <Roll>Take back the rest</Roll>
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setConfirmBack(false)}
                      >
                        <Roll>Leave it</Roll>
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="mt-2 text-sm text-dim underline-offset-4 hover:text-fg hover:underline"
                    onClick={() => setConfirmBack(true)}
                  >
                    Take back the rest publicly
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
        <Notice tone="warn">Stopped before the swap. Nothing has left the pool.</Notice>
        <button
          type="button"
          className="btn btn-ghost mt-4"
          disabled={busy}
          onClick={() => run(() => resumeQuoteOut(vault, t as OutTransfer))}
        >
          <Roll>Quote again</Roll>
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
            <ExtLink href={bscTx(t.facts.sweepTx)}>View transaction</ExtLink>
          </p>
        )}
        {keyReveal(
          <>
            Anyone with this key controls {short(t.facts.oneTimeBscAddress ?? "")}. Import it into a
            wallet only to recover funds sent there yourself.
          </>,
        )}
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
      <p role="status" className="mb-4 flex items-center gap-2 text-sm text-ember-light">
        <span aria-hidden className="size-2 animate-pulse rounded-full bg-ember-light" />
        Proving… {provingSecs}s · usually under a minute
      </p>
    ) : null;
  const costNow = t.facts.groupCostNow;
  const higherPrice =
    t.direction === "in" && t.facts.group && !t.facts.pocket && costNow ? (
      <div className="mt-6">
        <Notice tone="warn">
          Paying person {costNow.index + 1} now costs {fmtZec(costNow.amountIn, 8)} ZEC, more than
          planned. Underpass waits for the rate.
        </Notice>
        <button
          type="button"
          className="btn btn-ghost mt-3"
          disabled={busy}
          onClick={() =>
            runLocked(() => acceptHigherPrice({ vault }, t.id, costNow.index, costNow.amountIn))
          }
        >
          <Roll>Accept the higher price</Roll>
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
              <ExtLink href={bscTx(extraSent)}>View transaction</ExtLink>
            </>
          ) : (
            <>
              {extra?.token === "USDT"
                ? `${fmtUsdt(extra.amount)} is left on the one-time address after the swap.`
                : `${fmtBnb(extra?.amount, 6)} more than the note needs is on the one-time address.`}
            </>
          )}
        </Notice>
        {!extraSent && (
          <>
            <input
              aria-label={`Send the extra ${extra?.token ?? "BNB"} to`}
              value={extraTo}
              onChange={(e) => setExtraTo(e.target.value.trim())}
              placeholder="0x… a BNB Chain address"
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
              <Roll>{`Move the extra ${extra?.token ?? "BNB"}`}</Roll>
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
