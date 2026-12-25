"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import {
  FILL,
  PAID_BY,
  PAYOUTS,
  RELAYER,
  SHIELD_MINUTES,
  SIGNED_IN,
  SPAN_MINUTES,
  WAIT_MINUTES,
  isAddress,
  judgeGuess,
  readPayouts,
  readZcashInputs,
  type Receipt,
  type Verdict,
} from "@/lib/replay";

const SUSPECTS = [
  ["Contract", PAID_BY],
  ["Relayer", RELAYER],
  ["Test account 1", PAYOUTS[0].to],
  ["Payer's BNB wallet", SIGNED_IN],
] as const;

function verdictText(guess: string, v: Verdict): [string, string] {
  if (!("role" in v))
    return guess.toLowerCase() === SIGNED_IN
      ? ["0 of 3 payouts", "The payer. Not named."]
      : ["0 of 3 payouts", "Not named"];
  const n = `${String(v.found)} of 3 payouts`;
  if (v.role === "contract") return [n, "NEAR Intents, not the payer"];
  if (v.role === "relayer") return [n, "NEAR relayer, not the payer"];
  if (v.role === "payee") return [n, "Paid, not the payer"];
  return [n, "Token or service, not the payer"];
}

/** The challenge: look for any address in the three public payouts, read live from BNB Chain. */
export function FindWhoPaid() {
  const [guess, setGuess] = useState("");
  const [busy, setBusy] = useState(false);
  // False in the prerendered HTML and true once the page's script runs: until then a tap would
  // do nothing, so the buttons stay disabled instead of looking ready.
  const ready = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<[string, string] | null>(null);
  const [inputs, setInputs] = useState<number | null>(null);
  const receipts = useRef<Receipt[] | null>(null);

  const run = (f: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    f()
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  const check = (address: string) => {
    setGuess(address);
    setResult(null);
    if (!isAddress(address)) {
      setErr("Check the address");
      return;
    }
    run(async () => {
      receipts.current ??= await readPayouts();
      setResult(verdictText(address, judgeGuess(address, receipts.current)));
    });
  };

  return (
    <section id="find" className="mt-20 scroll-mt-20">
      <h2 className="lp-h text-[clamp(2.6rem,5vw,4.2rem)]">Suspects</h2>

      <div className="mt-6 flex flex-wrap gap-2">
        {SUSPECTS.map(([label, a]) => (
          <button
            key={a}
            type="button"
            className="lp-pill"
            disabled={busy || !ready}
            aria-pressed={guess === a}
            onClick={() => check(a)}
          >
            {label}
          </button>
        ))}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          check(guess.trim());
        }}
      >
        <input
          value={guess}
          onChange={(e) => setGuess(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          aria-label="Address"
          placeholder="Address"
          className="lp-mono min-w-0 flex-1 rounded-full border border-line-strong bg-raised px-5 py-3 text-[0.85rem] placeholder:text-faint focus:border-ink"
        />
        <button type="submit" className="lp-pill" disabled={busy || !ready || !guess.trim()}>
          Check
        </button>
      </form>

      <div aria-live="polite" className="mt-4">
        {busy && <p className="lp-sub text-sm">One moment…</p>}
        {err && <p className="text-sm text-bad">{err}</p>}
        {result && !busy && (
          <div className="lp-card px-5 py-4" data-testid="verdict">
            <p className="lp-h text-[2rem]">{result[0]}</p>
            <p className="lp-sub mt-1 text-sm leading-relaxed">{result[1]}</p>
          </div>
        )}
      </div>

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <div className="lp-card p-5">
          <p className="lp-h text-[1.8rem]">Zcash</p>
          {inputs === null ? (
            <button
              type="button"
              className="lp-pill mt-4"
              disabled={busy || !ready}
              onClick={() => run(async () => setInputs(await readZcashInputs()))}
            >
              Check
            </button>
          ) : (
            <p className="mt-4 text-sm" data-testid="zcash-inputs">
              <span className="lp-h text-[1.6rem]">{inputs}</span> transparent inputs{" "}
              <a
                href={`https://blockchair.com/zcash/transaction/${FILL.txid}`}
                target="_blank"
                rel="noreferrer"
                className="lp-link"
              >
                Blockchair ↗{" "}
              </a>
            </p>
          )}
        </div>
        <div id="analyst" className="lp-card scroll-mt-6 p-5">
          <h3 className="lp-h text-[1.8rem]">Linkable</h3>
          <dl className="mt-3 text-sm">
            {(
              [
                ["Between payouts", `${String(SPAN_MINUTES)} min`],
                ["ZEC to first payout", `${String(WAIT_MINUTES)} min`],
                ["Shielded to payment", `${String(SHIELD_MINUTES)} min`],
                ["1Click", "sees both ends"],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-t border-line py-2">
                <dt className="text-faint">{k}</dt>
                <dd className="font-mono">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
