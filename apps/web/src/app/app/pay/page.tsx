"use client";

import { decodePayLink, orchardRefundAddress, type PayLink } from "@underpass/core";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, ErrorNotice, ExtLink, Notice, PageHead, Row } from "@/components/app/ui";
import { ZecPay } from "@/components/app/zec-pay";
import { TransparentRefundNeeded } from "@/lib/flows/in";
import {
  forgetPayment,
  linkState,
  loadPayment,
  markPaidElsewhere,
  paymentInFlight,
  paymentProgress,
  payWithWallet,
  quoteLink,
  quoteLive,
  type LinkPayment,
  type PaymentProgress,
} from "@/lib/flows/pay";
import { bscTx, fmtBnb, fmtZec } from "@/lib/format";
import { network } from "@/lib/network";
import { useConnectZcash, useShieldedBalance, useZcashWallet } from "@/lib/zcash";
import { Roll } from "@/components/landing/roll";

/**
 * Pay someone's Underpass pay link in ZEC. The link names a one-time BNB Chain address and an
 * amount; the payment lands there as BNB, and the receiver's device moves it into their
 * Privacy Pools account. No Underpass account is needed here, and no BNB wallet.
 */
export default function PayPage() {
  const [link, setLink] = useState<PayLink | null>(null);
  const [linkErr, setLinkErr] = useState<unknown>(null);
  const [noLink, setNoLink] = useState(false);
  const [state, setState] = useState<"open" | "paid" | "collected" | null>(null);
  const [payment, setPayment] = useState<LinkPayment | null>(null);
  const [progress, setProgress] = useState<PaymentProgress | null>(null);
  const [refundTo, setRefundTo] = useState("");
  const [askTransparent, setAskTransparent] = useState(false);
  const [otherWallet, setOtherWallet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  // A failed background check: it clears itself once a later check succeeds.
  const [pollErr, setPollErr] = useState<unknown>(null);
  const z = useZcashWallet();
  const connect = useConnectZcash();
  const shielded = useShieldedBalance();
  // A pasted refund address is checked here, before 1Click is asked for a quote.
  const refundBad = useMemo(() => {
    if (!refundTo) return false;
    try {
      orchardRefundAddress(refundTo, network.network);
      return false;
    } catch {
      return true;
    }
  }, [refundTo]);

  useEffect(() => {
    const read = () => {
      // Opened without a link: say what the page is for, not that something is broken.
      setNoLink(window.location.hash.length < 2);
      try {
        const l = decodePayLink(
          window.location.hash,
          network.privacyPools?.nativeMinDepositWei ?? 0n,
        );
        if (l.network !== network.network) throw new Error(`${l.network} link`);
        setLink(l);
        setLinkErr(null);
        setPayment(loadPayment(l.to));
      } catch (e) {
        setLink(null);
        setLinkErr(e);
      }
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const refresh = useCallback(async () => {
    if (!link) return;
    setState(await linkState(link.to, link.wei));
    const p = loadPayment(link.to);
    setPayment(p);
    if (p && paymentInFlight(p)) {
      const progress = await paymentProgress(p);
      setProgress(progress);
      // Delivered: this browser no longer needs to remember which Zcash payment it was.
      if (progress.state === "delivered") forgetPayment(link.to);
    }
  }, [link]);

  useEffect(() => {
    if (!link) return;
    let live = true;
    const tick = () =>
      void refresh().then(
        () => {
          if (live) setPollErr(null);
        },
        (e: unknown) => {
          if (live) setPollErr(e);
        },
      );
    tick();
    const id = setInterval(tick, 15_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [link, refresh]);

  const run = (f: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    f()
      .catch((e: unknown) => setErr(e))
      .finally(() => setBusy(false));
  };

  const quote = (allowTransparent = false) =>
    run(async () => {
      if (!link) return;
      try {
        const p = await quoteLink(
          link,
          z.isConnected ? z : { shieldedAddress: refundTo || null, transparentAddress: null },
          allowTransparent,
        );
        setAskTransparent(false);
        setPayment(p);
      } catch (e) {
        if (e instanceof TransparentRefundNeeded) setAskTransparent(true);
        else throw e;
      }
    });

  if (noLink)
    return (
      <>
        <PageHead title="Pay link" />
        <div className="flex flex-wrap items-center gap-4">
          <Link prefetch={false} href="/app/send" className="btn btn-primary">
            <Roll>Spend</Roll>
          </Link>
          <Link
            prefetch={false}
            href="/app/keep?dir=in"
            className="text-sm text-dim underline-offset-4 hover:underline"
          >
            Create link
          </Link>
        </div>
      </>
    );
  if (linkErr !== null)
    return (
      <>
        <PageHead title="Pay link" />
        <ErrorNotice error={linkErr} />
      </>
    );
  if (!link) return <PageHead title="Pay link" />;

  const sent = payment !== null && paymentInFlight(payment);
  return (
    <>
      <PageHead title="Pay link" />
      <p className="mb-6 font-mono text-2xl">{fmtBnb(link.wei, 4)}</p>

      {(err ?? pollErr) !== null && (
        <div className="mb-4">
          <ErrorNotice error={err ?? pollErr} />
        </div>
      )}

      {state !== null && state !== "open" && !sent ? (
        <Notice tone={state === "paid" ? "ok" : "warn"}>
          {state === "paid" ? "Paid" : "Closed. Don't pay."}
        </Notice>
      ) : sent ? (
        <Card>
          <Row k="Sent" v={fmtZec(payment.amountIn, 8)} />
          <Row
            k="1Click"
            v={
              !progress || progress.state === "waiting"
                ? "Waiting"
                : progress.state === "swapping"
                  ? progress.detail
                  : progress.state === "delivered"
                    ? "Delivered"
                    : progress.state === "refunded"
                      ? "Refunded"
                      : "Failed"
            }
          />
          {progress?.state === "delivered" && progress.bscTx && (
            <Row k="BNB Chain" v={<ExtLink href={bscTx(progress.bscTx)}>transaction</ExtLink>} />
          )}
          <p className="mt-3 text-sm text-dim" aria-live="polite">
            {progress?.state === "delivered"
              ? ""
              : progress?.state === "refunded"
                ? ""
                : progress?.state === "failed"
                  ? progress.detail
                  : "Don't pay again."}
          </p>
        </Card>
      ) : !payment || !quoteLive(payment) ? (
        <Card>
          {z.isConnected ? (
            <p className="text-sm text-dim">
              NoirWallet{shielded !== null ? ` · ${shielded} ZEC` : ""}
            </p>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary w-full"
                disabled={busy}
                onClick={() => run(connect)}
              >
                <Roll>Connect NoirWallet</Roll>
              </button>
              <label className="mt-4 grid gap-1 text-sm">
                <span className="text-faint">Refund address</span>
                <input
                  spellCheck={false}
                  autoComplete="off"
                  value={refundTo}
                  onChange={(e) => setRefundTo(e.target.value.trim())}
                  placeholder="u1…"
                  aria-invalid={refundBad}
                  aria-describedby={refundBad ? "pay-refund-bad" : undefined}
                  className={`rounded-lg border border-line bg-transparent px-3 py-2 font-mono text-sm ${refundBad ? "text-bad" : ""}`}
                />
                {refundBad && (
                  <span id="pay-refund-bad" className="text-xs text-bad">
                    Check the address
                  </span>
                )}
              </label>
            </>
          )}
          {askTransparent ? (
            <div className="mt-4">
              <Notice tone="warn">Refund to t-address? Public.</Notice>
              <button
                type="button"
                className="btn mt-3 w-full"
                disabled={busy}
                onClick={() => quote(true)}
              >
                <Roll>Accept</Roll>
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary mt-4 w-full"
              disabled={busy || (!z.isConnected && (!refundTo || refundBad))}
              onClick={() => quote()}
            >
              <Roll>{busy ? "One moment…" : "Next"}</Roll>
            </button>
          )}
        </Card>
      ) : (
        <Card>
          <Row k="Pay" v={fmtZec(payment.amountIn, 8)} />
          <Row k="Receives" v={fmtBnb(payment.wei, 5)} />
          {payment.deadline && (
            <Row
              k="Until"
              v={new Date(payment.deadline).toLocaleTimeString([], { timeStyle: "short" })}
            />
          )}
          {z.isConnected && !otherWallet ? (
            <>
              <button
                type="button"
                className="btn btn-primary mt-4 w-full"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    setPayment(
                      await payWithWallet(payment, {
                        shieldedAddress: z.shieldedAddress,
                        transparentAddress: z.transparentAddress,
                        shieldedBalance: shielded,
                        chainId: z.chainId,
                        signAndSendTransaction: (tx) => z.signAndSendTransaction(tx),
                      }),
                    );
                    await refresh();
                  })
                }
              >
                <Roll>{busy ? "Confirm…" : "Pay"}</Roll>
              </button>
              <button
                type="button"
                className="mt-3 text-sm text-faint underline-offset-4 hover:text-dim hover:underline"
                onClick={() => setOtherWallet(true)}
              >
                Other wallet
              </button>
            </>
          ) : (
            <>
              <ZecPay address={payment.depositAddress} zats={BigInt(payment.amountIn)} />
              <button
                type="button"
                className="btn mt-4 w-full"
                onClick={() => {
                  setPayment(markPaidElsewhere(payment));
                  void refresh();
                }}
              >
                <Roll>Sent</Roll>
              </button>
            </>
          )}
        </Card>
      )}
    </>
  );
}
