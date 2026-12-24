"use client";

import { GROUP_GAP } from "@underpass/core";
import { useRef, useState, useSyncExternalStore } from "react";
import {
  FILL,
  PAID_BY,
  PAYOUTS,
  RELAYER,
  SHIELD,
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
  ["The contract that paid", PAID_BY],
  ["The relayer", RELAYER],
  ["Test account 1", PAYOUTS[0].to],
  ["The payer's own BNB wallet", SIGNED_IN],
] as const;

const minutes = (ms: number) => String(ms / 60_000);

function verdictText(guess: string, v: Verdict): [string, string] {
  if (!("role" in v))
    return guess.toLowerCase() === SIGNED_IN
      ? [
          "In 0 of 3 payouts.",
          "This is the wallet that was signed in to Underpass that day. Nothing in the payouts points to it.",
        ]
      : ["In 0 of 3 payouts.", "Nothing in the payouts points to this address."];
  const n = `In ${String(v.found)} of 3 payouts.`;
  if (v.role === "contract")
    return [
      n,
      "It's NEAR Intents' contract. Every payout NEAR Intents makes on BNB Chain comes from it, so it isn't the payer.",
    ];
  if (v.role === "relayer")
    return [
      n,
      "It's NEAR's relayer. It submits payouts for everyone who uses NEAR Intents, so it isn't the payer.",
    ];
  if (v.role === "payee")
    return [
      n,
      "It's one of the three people paid. Their payout doesn't name the other two, or who paid.",
    ];
  return [n, "It's named in the payout, but it isn't a payer: it's a token or service contract."];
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
      setErr("That isn't a BNB Chain address. It starts with 0x and has 40 more characters.");
      return;
    }
    run(async () => {
      receipts.current ??= await readPayouts();
      setResult(verdictText(address, judgeGuess(address, receipts.current)));
    });
  };

  return (
    <section id="find" className="mt-20 scroll-mt-20">
      <h2 className="lp-h text-3xl sm:text-4xl">You&apos;re the analyst.</h2>
      <p className="lp-sub mt-3 max-w-xl text-[0.95rem] leading-relaxed">
        Pick a suspect or paste any address. This page reads the three payouts from BNB Chain and
        looks for it in every field. Your guess stays in your browser.
      </p>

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
          aria-label="Any BNB Chain address"
          placeholder="0x… any BNB Chain address"
          className="lp-mono min-w-0 flex-1 rounded-full border border-white/15 bg-black/50 px-4 py-2 text-[0.8rem] placeholder:text-white/60"
        />
        <button type="submit" className="lp-pill" disabled={busy || !ready || !guess.trim()}>
          Check
        </button>
      </form>

      <div aria-live="polite" className="mt-4">
        {busy && <p className="lp-sub text-sm">Reading public records…</p>}
        {err && <p className="text-sm text-[#ffb48a]">{err}</p>}
        {result && !busy && (
          <div className="lp-card px-5 py-4" data-testid="verdict">
            <p className="text-lg tracking-tight">{result[0]}</p>
            <p className="lp-sub mt-1 text-sm leading-relaxed">{result[1]}</p>
          </div>
        )}
      </div>

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <div className="lp-card p-5">
          <p className="text-sm">Try the Zcash side</p>
          <p className="lp-sub mt-2 text-sm leading-relaxed">
            An explorer names a Zcash payer through the payment&apos;s transparent inputs.
          </p>
          {inputs === null ? (
            <button
              type="button"
              className="lp-pill mt-4"
              disabled={busy || !ready}
              onClick={() => run(async () => setInputs(await readZcashInputs()))}
            >
              Ask Blockchair
            </button>
          ) : (
            <p className="mt-4 text-sm" data-testid="zcash-inputs">
              <span className="text-lg">{inputs}</span> transparent inputs, so{" "}
              <a
                href={`https://blockchair.com/zcash/transaction/${FILL.txid}`}
                target="_blank"
                rel="noreferrer"
                className="underline decoration-white/25 underline-offset-2 hover:text-white"
              >
                the explorer
              </a>{" "}
              {inputs === 0 ? "names no payer." : "names a payer."}
            </p>
          )}
        </div>
        <div id="analyst" className="lp-card scroll-mt-6 p-5">
          <h3 className="text-sm font-normal">What a good analyst could still work out</h3>
          <ul className="lp-sub mt-2 list-disc space-y-1.5 pl-4 text-sm leading-relaxed">
            <li>
              Three payouts in {SPAN_MINUTES} minutes look like one payer. When you pay a list,
              Underpass now leaves a random {minutes(GROUP_GAP.minMs)} to {minutes(GROUP_GAP.maxMs)}{" "}
              minutes between people.
            </li>
            <li>
              {FILL.zec} ZEC left the shielded pool {WAIT_MINUTES} minutes before the first payout.
              That&apos;s a guess by timing, and it still names no one.
            </li>
            <li>1Click ran the swaps, so it knows both ends.</li>
            <li>
              1Click&apos;s public status for a Pocket fill or a Bring back names the Zcash refund
              address the payer gave. Payments that share it are tied together.
            </li>
            <li>
              The test ZEC was{" "}
              <a
                href={`https://blockchair.com/zcash/transaction/${SHIELD.txid}`}
                target="_blank"
                rel="noreferrer"
                className="underline decoration-white/25 underline-offset-2 hover:text-white"
              >
                shielded from a transparent address
              </a>{" "}
              {SHIELD_MINUTES} minutes before this payment, so its timing points at that address.
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
