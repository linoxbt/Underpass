"use client";

import {
  formatAmount,
  parseAmount,
  ZEC_DECIMALS,
  type GroupPayee,
  type GroupToken,
  type InTransfer,
  type Transfer,
} from "@underpass/core";
import { useEffect, useState } from "react";
import { ErrorNotice, ExtLink, onRadioKeys } from "@/components/app/ui";
import { readHeldZec } from "@/lib/confidential";
import { poolGasReserve } from "@/lib/flows/common";
import {
  acceptHigherPrice,
  addPocketSpend,
  canCancelPayment,
  cancelPayment,
  closePocket,
  quoteGroup,
  type PocketSpend,
} from "@/lib/flows/group";
import { cleanAmountInput, duration, fmtBnb, fmtUsdt, fmtZec, bscTx, short } from "@/lib/format";
import { network } from "@/lib/network";
import { loadOneTimeKey } from "@/lib/transfers";
import type { Vault } from "@/lib/vault";
import { Roll } from "@/components/landing/roll";

type Kind = PocketSpend["kind"];
const KINDS: readonly [Kind, string][] = [
  ["pool", "Into the pool"],
  ["person", "To a person"],
  ["zcash", "To Zcash"],
];

/** Any valid address prices a dry quote; the real recipient comes with the spend. */
const PRICE_RECIPIENT = "0x5b861dfc817daeb8322f67B70AA97C54CaDc8B74";

function spendLabel(p: GroupPayee): string {
  if (p.pool) return `Into the pool · ${fmtBnb(p.amount, 4)}`;
  if (p.token === "ZEC") return `To Zcash · ${fmtZec(p.amount, 6)}`;
  const amount = p.token === "USDT" ? fmtUsdt(p.amount) : fmtBnb(p.amount, 6);
  return `To ${short(p.to)} · ${amount}`;
}

function spendStatus(p: GroupPayee) {
  if (p.status === "paid") {
    return p.payoutTx && p.token !== "ZEC" ? (
      <ExtLink href={bscTx(p.payoutTx)}>paid</ExtLink>
    ) : (
      <span className="text-shield-light">paid</span>
    );
  }
  if (p.status === "skipped") {
    return <span className="text-faint">{p.cancelled ? "cancelled" : "skipped"}</span>;
  }
  if (p.status === "sent") return <span className="text-dim">sending</span>;
  return <span className="text-faint">waiting</span>;
}

/**
 * A Pocket: ZEC held on NEAR's private shard, owned by this device's one-time key. Shows the
 * balance and how long it has been held, and spends a part at a time.
 */
export function PocketPanel({
  t,
  vault,
  onChange,
}: {
  t: InTransfer;
  vault: Vault;
  onChange: (t: Transfer) => void;
}) {
  const open = t.step === "pocket" && !t.facts.pocketClosing;
  // A Pocket that failed while paying can still be emptied, or have a spend cancelled.
  const live = (t.step === "pocket" || t.resumeStep === "pocket") && !t.facts.pocketClosing;
  const spends = t.facts.group ?? [];
  const busySpend = spends.some((p) => p.status !== "paid" && p.status !== "skipped");
  const [held, setHeld] = useState<bigint | null | undefined>(undefined);
  const [kind, setKind] = useState<Kind>("pool");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [token, setToken] = useState<GroupToken>("BNB");
  const [cost, setCost] = useState<{ key: string; zat: bigint | null } | null>(null);
  const [gas, setGas] = useState<bigint | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  // The balance, read from the private account itself.
  const account = t.facts.holdAccount;
  useEffect(() => {
    if ((t.step !== "pocket" && t.resumeStep !== "pocket") || !account) return;
    let live = true;
    const read = () =>
      void loadOneTimeKey(vault, t.id)
        .then((k) => (k ? readHeldZec(k, account) : null))
        .then((z) => {
          if (!live) return;
          setHeld(z);
          setNow(Date.now());
        })
        .catch(() => live && setHeld(null));
    read();
    const id = setInterval(read, 30_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [vault, t.id, t.step, t.resumeStep, account, t.updatedAt]);

  // A spend into the pool pays the deposit plus the gas to make it, as a pay link does.
  useEffect(() => {
    void poolGasReserve()
      .then(setGas)
      .catch(() => setGas(null));
  }, []);

  const filledAt = t.history.find((h) => h.event === "pocket_funded")?.at;
  const decimals = kind === "zcash" ? ZEC_DECIMALS : 18;
  const value = parseAmount(amount, decimals);
  const min = network.privacyPools?.nativeMinDepositWei ?? 0n;

  // What a BNB or USDT spend costs in ZEC today, so a spend the Pocket can't cover isn't sent.
  const priceKey =
    kind === "zcash" || !value || (kind === "pool" && gas === null)
      ? null
      : `${kind}|${token}|${value.toString()}`;
  useEffect(() => {
    if (!priceKey || !value || kind === "zcash") return;
    let live = true;
    const pay = kind === "pool" ? value + (gas ?? 0n) : value;
    const id = setTimeout(() => {
      quoteGroup({
        payees: [{ to: PRICE_RECIPIENT, amount: pay }],
        token: kind === "pool" ? "BNB" : token,
      })
        .then((r) => live && setCost({ key: priceKey, zat: r.perPerson[0] ?? null }))
        .catch(() => live && setCost({ key: priceKey, zat: null }));
    }, 400);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [priceKey, value, kind, token, gas]);
  const zat = kind === "zcash" ? value : cost?.key === priceKey ? cost.zat : undefined;

  let problem: string | null = null;
  if (!value) problem = "Enter an amount";
  else if (kind === "pool" && value < min) problem = `The pool takes at least ${fmtBnb(min, 2)}`;
  else if (kind !== "pool" && !to)
    problem = kind === "zcash" ? "Add a u1… address" : "Add an address";
  else if (zat === undefined) problem = "Getting a price…";
  else if (zat === null) problem = "No price right now";
  else if (held === null) problem = "Can't read the Pocket right now";
  else if (held !== undefined && zat > held) problem = "More than the Pocket holds";

  const spend = () => {
    if (!value) return;
    const s: PocketSpend =
      kind === "pool"
        ? { kind, depositWei: value }
        : kind === "zcash"
          ? { kind, to, amount: value }
          : { kind, to, amount: value, token };
    setBusy(true);
    setErr(null);
    addPocketSpend({ vault }, t.id, s)
      .then(({ pocket, link }) => {
        onChange(pocket);
        // A spend into the pool made a pay link of the user's own: the runner watches it too.
        if (link) onChange(link);
        setAmount("");
        setTo("");
      })
      .catch((e: unknown) => setErr(e))
      .finally(() => setBusy(false));
  };
  const cancel = (i: number) => {
    setBusy(true);
    setErr(null);
    cancelPayment({ vault }, t.id, i)
      .then(onChange)
      .catch((e: unknown) => setErr(e))
      .finally(() => setBusy(false));
  };
  const costNow = t.facts.groupCostNow;
  const accept = (index: number, amountIn: string) => {
    setBusy(true);
    setErr(null);
    acceptHigherPrice({ vault }, t.id, index, amountIn)
      .then(onChange)
      .catch((e: unknown) => setErr(e))
      .finally(() => setBusy(false));
  };
  const empty = () => {
    setBusy(true);
    setErr(null);
    closePocket({ vault }, t.id)
      .then(onChange)
      .catch((e: unknown) => setErr(e))
      .finally(() => setBusy(false));
  };

  return (
    <div className="mt-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Pocket</p>
          <p className="font-display text-2xl">
            {t.step !== "pocket"
              ? "—"
              : held === undefined
                ? "…"
                : held === null
                  ? "?"
                  : `${fmtZec(held, 6)}`}
          </p>
        </div>
        {filledAt && t.step === "pocket" && (
          <p className="text-right text-xs text-faint">
            Held {duration(Math.max(0, Math.floor(((now ?? filledAt) - filledAt) / 1000)))}
            <br />
            on NEAR&apos;s private shard
          </p>
        )}
      </div>

      {spends.length > 0 && (
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
          {spends.map((p, i) => (
            <li key={i} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="font-mono text-dim">{spendLabel(p)}</span>
              <span className="flex items-center gap-3 text-xs">
                {spendStatus(p)}
                {live && costNow?.index === i && canCancelPayment(p) && (
                  <button
                    type="button"
                    className="text-ember-light underline-offset-4 hover:underline"
                    disabled={busy}
                    title="It now costs more than when you added it."
                    onClick={() => accept(i, costNow.amountIn)}
                  >
                    Accept {fmtZec(costNow.amountIn, 6)} ZEC
                  </button>
                )}
                {live && canCancelPayment(p) && (
                  <button
                    type="button"
                    className="text-faint underline-offset-4 hover:text-fg hover:underline"
                    disabled={busy}
                    onClick={() => cancel(i)}
                  >
                    Cancel
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {open && (
        <div className="mt-5 rounded-xl border border-line p-4">
          <div
            className="mb-3 flex flex-wrap gap-1.5"
            role="radiogroup"
            aria-label="Spend"
            onKeyDown={onRadioKeys}
          >
            {KINDS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                tabIndex={kind === k ? 0 : -1}
                onClick={() => {
                  setKind(k);
                  setAmount("");
                }}
                className={`rounded-full px-3.5 py-1.5 text-[0.8rem] font-medium transition-colors ${kind === k ? "bg-ink text-on-ink" : "bg-fg/5 text-dim hover:bg-fg/10 hover:text-fg"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {kind !== "pool" && (
            <input
              aria-label="Spend to"
              spellCheck={false}
              autoComplete="off"
              value={to}
              onChange={(e) => setTo(e.target.value.trim())}
              placeholder={kind === "zcash" ? "u1… shielded address" : "0x… BNB Chain address"}
              className="mb-2 w-full rounded-lg border border-line bg-transparent px-3 py-2 font-mono text-sm"
            />
          )}
          {kind === "zcash" && t.facts.groupRestTo && !to && (
            <button
              type="button"
              onClick={() => setTo(t.facts.groupRestTo ?? "")}
              className="mb-2 text-xs text-faint underline-offset-4 hover:text-dim hover:underline"
            >
              Use the address it was filled from
            </button>
          )}
          <div className="flex items-center gap-2">
            <input
              aria-label="Spend amount"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(cleanAmountInput(e.target.value))}
              placeholder={kind === "pool" ? "0.02" : kind === "zcash" ? "0.005" : "0.30"}
              className="min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 py-2 text-right font-mono text-sm"
            />
            {kind === "person" ? (
              <div
                className="flex gap-1"
                role="radiogroup"
                aria-label="Paid in"
                onKeyDown={onRadioKeys}
              >
                {(["BNB", "USDT"] as const).map((x) => (
                  <button
                    key={x}
                    type="button"
                    role="radio"
                    aria-checked={token === x}
                    tabIndex={token === x ? 0 : -1}
                    onClick={() => setToken(x)}
                    className={`rounded-full px-3.5 py-1.5 text-[0.8rem] font-medium transition-colors ${token === x ? "bg-ink text-on-ink" : "bg-fg/5 text-dim hover:bg-fg/10 hover:text-fg"}`}
                  >
                    {x}
                  </button>
                ))}
              </div>
            ) : (
              <span className="font-mono text-sm text-faint">
                {kind === "pool" ? "BNB" : "ZEC"}
              </span>
            )}
          </div>
          <p className="mt-2 text-xs text-faint">
            {kind === "pool"
              ? "Becomes a new Privacy Pools note of yours on BNB Chain."
              : kind === "zcash"
                ? "Sent to a shielded address from the private shard; the fee comes out of it."
                : "Paid an exact amount by a 1Click solver, not by you."}
            {zat && kind !== "zcash" ? ` Costs ≈ ${formatAmount(zat, ZEC_DECIMALS, 6)} ZEC.` : ""}
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className="btn btn-primary flex-1"
              disabled={busy || busySpend || problem !== null}
              onClick={spend}
            >
              <Roll>{busySpend ? "Spending…" : (problem ?? "Spend")}</Roll>
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy || !t.facts.groupRestTo}
              onClick={empty}
              title="Send what is left back to your shielded address"
            >
              <Roll>Empty to Zcash</Roll>
            </button>
          </div>
        </div>
      )}
      {!open && live && (
        <button
          type="button"
          className="btn btn-ghost mt-4"
          disabled={busy || !t.facts.groupRestTo}
          onClick={empty}
        >
          <Roll>Empty to Zcash</Roll>
        </button>
      )}
      {t.facts.pocketClosing && t.step === "pocket" && (
        <p className="mt-3 text-sm text-dim">Sending what is left back to your shielded address.</p>
      )}
      {err !== null && (
        <div className="mt-3">
          <ErrorNotice error={err} />
        </div>
      )}
      <p className="mt-3 text-xs text-faint">
        Runs while Underpass is open. Only this device&apos;s key can spend it.
      </p>
    </div>
  );
}
