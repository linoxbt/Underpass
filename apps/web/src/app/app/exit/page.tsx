"use client";

import { ANONYMITY_GATE_DEFAULTS, checkExitRecipient, type InTransfer } from "@underpass/core";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { type Address } from "viem";
import { RequireUnlock } from "@/components/app/unlock";
import { Card, ErrorNotice, Notice, PageHead, Row } from "@/components/app/ui";
import {
  exitInFlight,
  exitKnown,
  exitNote,
  gateFor,
  hasExited,
  type GateView,
} from "@/lib/flows/exit";
import { duration, fmtBnb, short } from "@/lib/format";
import { loadTransfer } from "@/lib/transfers";
import { withTransferLock } from "@/lib/locks";
import { network } from "@/lib/network";
import { useSession } from "@/lib/session";
import { Roll } from "@/components/landing/roll";

export default function ExitPage() {
  return (
    <>
      <PageHead title="Withdraw" />
      <RequireUnlock>
        <Suspense>
          <ExitList />
        </Suspense>
      </RequireUnlock>
    </>
  );
}

function ExitList() {
  const s = useSession();
  const focus = useSearchParams().get("id");
  const notes = s.transfers.filter(
    (t): t is InTransfer => t.direction === "in" && (t.step === "in_pool" || t.step === "exiting"),
  );
  if (notes.length === 0) {
    return (
      <Card className="max-w-xl">
        <p className="text-dim">No private balances yet.</p>
        <Link prefetch={false} href="/app/keep?dir=in" className="btn btn-primary mt-5">
          <Roll>Bring back to BNB Chain</Roll>
        </Link>
      </Card>
    );
  }
  // The focused note first, then the rest in their existing (newest-first) order.
  const sorted = focus
    ? [...notes.filter((t) => t.id === focus), ...notes.filter((t) => t.id !== focus)]
    : notes;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {sorted.map((t) => (
        <ExitCard key={t.id} t={t} />
      ))}
    </div>
  );
}

function ExitCard({ t }: { t: InTransfer }) {
  const s = useSession();
  const [gate, setGate] = useState<GateView | null | undefined>(undefined);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [force, setForce] = useState(false);
  const [asUsdt, setAsUsdt] = useState(false);
  /** Bumped by Retry after a failed wait check. */
  const [checks, setChecks] = useState(0);

  useEffect(() => {
    const commitment = t.facts.noteCommitment;
    if (!commitment) return;
    const load = () => gateFor(commitment, s.transfers).then(setGate, () => setGate(null));
    void load();
    const timer = window.setInterval(() => void load(), 2 * 60_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload on the timer, not on every transfer save
  }, [t.facts.noteCommitment, checks]);

  const exit = (recipient: Address, opts: { force: boolean; token: "BNB" | "USDT" }) => {
    if (!s.vault) return;
    const vault = s.vault;
    setBusy(true);
    setErr(null);
    // Read the transfer again under the lock: another tab may have moved it since this render.
    withTransferLock(t.id, async () => {
      const now = await loadTransfer(vault, t.id);
      if (now?.direction !== "in") throw new Error("This transfer is no longer on this device.");
      return exitNote(vault, now, recipient, opts);
    })
      .then((n) => s.upsert(n))
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  if (hasExited(t)) {
    return (
      <Card>
        <p className="font-display text-xl tracking-tight">{fmtBnb(t.facts.noteValue)}</p>
        <Notice tone="ok">
          Withdrawn{t.facts.exitToken === "USDT" ? " as USDT" : ""} to{" "}
          {short(t.facts.exitRecipient)}.
        </Notice>
      </Card>
    );
  }
  // With the relayer: the runner settles it, either way, without being asked again.
  if (exitInFlight(t)) {
    return (
      <Card>
        <p className="font-display text-xl tracking-tight">{fmtBnb(t.facts.noteValue)}</p>
        <p className="mt-3 text-sm text-dim" role="status">
          Withdrawal to <span className="font-mono text-fg">{short(t.facts.exitRecipient)}</span> is
          with the relayer…
        </p>
      </Card>
    );
  }
  // A note set to deliver itself is managed on its transfer page, not here.
  if (t.facts.deliverTo) {
    return (
      <Card>
        <p className="font-display text-xl tracking-tight">{fmtBnb(t.facts.noteValue)}</p>
        <p className="mt-3 text-sm text-dim">
          Delivers{t.facts.deliverToken === "USDT" ? " as USDT" : ""} to{" "}
          <span className="font-mono text-fg">{short(t.facts.deliverTo)}</span> when ready.
        </p>
        <Link prefetch={false} href={`/app/transfer?id=${t.id}`} className="btn btn-ghost mt-4">
          <Roll>Change or cancel</Roll>
        </Link>
      </Card>
    );
  }
  const check = to ? checkExitRecipient(to, exitKnown(s.transfers, s.owner)) : null;
  const valid = check?.ok ?? false;
  const open = gate?.ready ?? false;
  // The button says what it waits for, so a disabled one is never a mystery.
  const label = busy
    ? "Proving…"
    : !to
      ? "Enter an address"
      : !valid
        ? "Check the address"
        : gate === undefined
          ? "Checking the wait…"
          : !open && !force
            ? "Waiting for the crowd"
            : !open
              ? "Withdraw anyway"
              : "Withdraw";
  const disabled = !valid || busy || gate === undefined || (!open && !force);
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <p className="font-display text-2xl tracking-tight">{fmtBnb(t.facts.noteValue)}</p>
        <Link
          prefetch={false}
          href={`/app/transfer?id=${t.id}`}
          aria-label="Transfer details"
          className="text-sm text-dim hover:text-fg"
        >
          →
        </Link>
      </div>
      <div className="mt-4 rounded-xl border border-line px-4">
        <Row
          k="Later deposits"
          v={
            gate
              ? `${String(gate.laterDeposits)} / ${String(ANONYMITY_GATE_DEFAULTS.minLaterDeposits)}`
              : gate === null
                ? "unknown"
                : "…"
          }
        />
        <Row k="Age" v={gate ? duration(gate.ageSeconds) : gate === null ? "unknown" : "…"} />
        <Row
          k="Wait"
          v={
            gate
              ? open
                ? "over"
                : gate.etaSeconds === null
                  ? "quiet pool"
                  : `opens in ~${duration(gate.etaSeconds)}`
              : gate === null
                ? "unknown"
                : "…"
          }
        />
      </div>
      {gate === null && (
        <p className="mt-2 text-sm text-dim">
          The pool&apos;s public data didn&apos;t load.{" "}
          <button
            type="button"
            className="underline underline-offset-4 hover:text-fg"
            onClick={() => {
              setGate(undefined);
              setChecks((n) => n + 1);
            }}
          >
            Retry
          </button>
        </p>
      )}
      <div className="mt-6 flex items-center justify-between">
        <label className="eyebrow block" htmlFor={`to-${t.id}`}>
          To
        </label>
        {network.privacyPools?.usdt && (
          <div role="group" aria-label="Receive as" className="flex gap-1">
            {(["BNB", "USDT"] as const).map((tk) => (
              <button
                key={tk}
                type="button"
                aria-pressed={(tk === "USDT") === asUsdt}
                onClick={() => setAsUsdt(tk === "USDT")}
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[0.65rem] tracking-wider transition-colors ${(tk === "USDT") === asUsdt ? "border-line-strong text-fg" : "border-transparent text-faint hover:text-dim"}`}
              >
                {tk}
              </button>
            ))}
          </div>
        )}
      </div>
      <input
        id={`to-${t.id}`}
        className="field mt-2 text-sm"
        placeholder="0x… fresh address"
        value={to}
        onChange={(e) => setTo(e.target.value.trim())}
      />
      {check && !check.ok && <p className="mt-2 text-sm text-bad">{check.reason}</p>}
      {check?.ok && check.warning && <p className="mt-2 text-sm text-dim">{check.warning}</p>}
      {!open && gate !== undefined && (
        <label className="mt-4 flex items-start gap-2 text-sm text-dim">
          <input
            type="checkbox"
            className="mt-1"
            checked={force}
            onChange={(e) => setForce(e.target.checked)}
          />
          {gate
            ? "Withdraw early (smaller crowd)"
            : "Withdraw without the wait check (crowd unknown)"}
        </label>
      )}
      {!open && force && (
        <p role="alert" className="mt-3 text-sm text-ember-light">
          {gate
            ? `Only ${String(gate.laterDeposits)} deposit${gate.laterDeposits === 1 ? "" : "s"} since yours. Easy to pair with your deposit.`
            : "Crowd unknown right now."}
        </p>
      )}
      <button
        type="button"
        className="btn btn-primary mt-5 w-full"
        disabled={disabled}
        onClick={() => exit(to as Address, { force, token: asUsdt ? "USDT" : "BNB" })}
      >
        <Roll>{label}</Roll>
      </button>
      {/* A disabled button can't be focused, so say what it waits for out loud. */}
      <p className="sr-only" aria-live="polite">
        {disabled ? label : ""}
      </p>
      {err && (
        <div className="mt-3">
          <ErrorNotice error={new Error(err)} />
        </div>
      )}
    </Card>
  );
}
