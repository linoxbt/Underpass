"use client";

import { ANONYMITY_GATE_DEFAULTS, type InTransfer } from "@underpass/core";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { isAddress, type Address } from "viem";
import { RequireUnlock } from "@/components/app/unlock";
import { Card, Notice, PageHead, Row } from "@/components/app/ui";
import { exitNote, gateFor, hasExited, type GateView } from "@/lib/flows/exit";
import { duration, fmtBnb, short } from "@/lib/format";
import { useSession } from "@/lib/session";

export default function ExitPage() {
  return (
    <>
      <PageHead
        eyebrow="Private exit"
        title="Take a pool note out, to any address"
        lead="The relayer submits the withdrawal and pays its gas, so the address you name never touches the one-time account, your Zcash wallet, or Underpass."
      />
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
    (t): t is InTransfer => t.direction === "in" && t.step === "in_pool",
  );
  if (notes.length === 0) {
    return (
      <Card className="max-w-xl">
        <p className="text-dim">No pool notes to exit yet. Bridge in from Zcash to make one.</p>
        <Link href="/app/bridge-in" className="btn btn-primary mt-5">
          Bridge in
        </Link>
      </Card>
    );
  }
  const sorted = focus ? [...notes].sort((a) => (a.id === focus ? -1 : 1)) : notes;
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

  useEffect(() => {
    if (!t.facts.noteCommitment) return;
    gateFor(t.facts.noteCommitment).then(setGate, () => setGate(null));
  }, [t.facts.noteCommitment]);

  if (hasExited(t)) {
    return (
      <Card>
        <p className="font-display text-xl tracking-tight">{fmtBnb(t.facts.noteValue)}</p>
        <Notice tone="ok">Exited to {short(t.facts.exitRecipient)}.</Notice>
      </Card>
    );
  }
  const valid = isAddress(to);
  const open = gate?.ready ?? false;
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <p className="font-display text-2xl tracking-tight">{fmtBnb(t.facts.noteValue)}</p>
        <Link href={`/app/transfer?id=${t.id}`} className="text-sm text-dim hover:text-fg">
          details →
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
        <Row k="Age" v={gate ? duration(gate.ageSeconds) : "…"} />
        <Row
          k="Gate"
          v={
            gate
              ? open
                ? "open"
                : gate.etaSeconds === null
                  ? "waiting, pool is quiet"
                  : `opens in ~${duration(gate.etaSeconds)}`
              : "…"
          }
        />
      </div>
      <label className="eyebrow mt-6 block" htmlFor={`to-${t.id}`}>
        Recipient on BNB Chain
      </label>
      <input
        id={`to-${t.id}`}
        className="field mt-2 text-sm"
        placeholder="0x… a fresh address is best"
        value={to}
        onChange={(e) => setTo(e.target.value.trim())}
      />
      {!open && gate && (
        <label className="mt-4 flex items-start gap-2 text-sm text-dim">
          <input
            type="checkbox"
            className="mt-1"
            checked={force}
            onChange={(e) => setForce(e.target.checked)}
          />
          Exit before the gate opens. Fewer deposits to hide among makes the exit easier to match.
        </label>
      )}
      <button
        type="button"
        className="btn btn-primary mt-5 w-full"
        disabled={!valid || busy || (!open && !force)}
        onClick={() => {
          if (!s.vault) return;
          setBusy(true);
          setErr(null);
          exitNote(s.vault, t, to as Address, { force })
            .then((n) => s.upsert(n))
            .catch((e: unknown) =>
              setErr(e instanceof Error ? (e.message.split("\n")[0] ?? "") : String(e)),
            )
            .finally(() => setBusy(false));
        }}
      >
        {busy ? "Proving and relaying…" : "Exit privately"}
      </button>
      {err && <p className="mt-3 text-sm text-bad">{err}</p>}
    </Card>
  );
}
