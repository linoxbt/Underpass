"use client";

import { formatAmount, isTerminal, parseAmount, ZEC_DECIMALS } from "@underpass/core";
import type { InTransfer } from "@underpass/core";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Card, ErrorNotice, Eyebrow } from "@/components/app/ui";
import { readHeldZec } from "@/lib/confidential";
import { POCKET_MIN_ZAT, startPocket } from "@/lib/flows/group";
import { fundBridgeIn, TransparentRefundNeeded } from "@/lib/flows/in";
import { cleanAmountInput } from "@/lib/format";
import { useSession } from "@/lib/session";
import { loadOneTimeKey } from "@/lib/transfers";
import { useConnectZcash, useShieldedBalance, useZcashWallet } from "@/lib/zcash";

export type OpenPocket = { id: string; held: bigint; busy: boolean };

const isPocket = (t: { direction: string; facts: object }): t is InTransfer =>
  t.direction === "in" && Boolean((t as InTransfer).facts.pocket);

/**
 * The fullest open Pocket in this browser, with the ZEC its private account holds right now.
 * `undefined` while that is being read; `null` when there is no Pocket to pay from.
 */
export function usePocket(): { pocket: OpenPocket | null | undefined; filling: InTransfer | null } {
  const s = useSession();
  const { vault, transfers } = s;
  const [held, setHeld] = useState<Record<string, bigint | null>>({});
  const open = useMemo(
    () => transfers.filter(isPocket).filter((t) => t.step === "pocket" && !t.facts.pocketClosing),
    [transfers],
  );
  const filling =
    transfers
      .filter(isPocket)
      .find((t) => !isTerminal(t) && ["funding", "swapping"].includes(t.step)) ?? null;
  // Read again when a spend lands, and every 30 seconds.
  const key = open.map((t) => `${t.id}:${String(t.updatedAt)}`).join("|");
  useEffect(() => {
    if (!vault || open.length === 0) return;
    let live = true;
    const read = () => {
      for (const t of open) {
        const account = t.facts.holdAccount;
        if (!account) continue;
        void loadOneTimeKey(vault, t.id)
          .then((k) => (k ? readHeldZec(k, account) : null))
          .catch(() => null)
          .then((z) => live && setHeld((h) => ({ ...h, [t.id]: z })));
      }
    };
    read();
    const id = setInterval(read, 30_000);
    return () => {
      live = false;
      clearInterval(id);
    };
    // `key` stands for `open`: its ids and when each last changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vault, key]);
  if (open.length === 0) return { pocket: null, filling };
  let best: OpenPocket | null = null;
  let unread = false;
  for (const t of open) {
    const z = held[t.id];
    if (z === undefined) unread = true;
    if (z === undefined || z === null) continue;
    const busy = (t.facts.group ?? []).some((p) => p.status !== "paid" && p.status !== "skipped");
    if (!best || (best.busy && !busy) || (best.busy === busy && z > best.held)) {
      best = { id: t.id, held: z, busy };
    }
  }
  return { pocket: best ?? (unread ? undefined : null), filling };
}

/** The Pocket on Spend: what it holds, and adding to it with one approval in NoirWallet. */
export function PocketCard({
  pocket,
  filling,
}: {
  pocket: OpenPocket | null | undefined;
  filling: InTransfer | null;
}) {
  const s = useSession();
  const z = useZcashWallet();
  const connectZcash = useConnectZcash();
  const shielded = useShieldedBalance();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const zat = parseAmount(amount, ZEC_DECIMALS);
  const have = shielded === null ? null : parseAmount(shielded, ZEC_DECIMALS);

  const add = async (amountZec: bigint) => {
    const vault = await s.openForPay();
    let t;
    try {
      t = await startPocket({ vault }, { amountZec, zcash: z });
    } catch (e) {
      // What is left in a Pocket goes back to this address, so it has to be shielded.
      throw e instanceof TransparentRefundNeeded ? new Error("Use a u1 address.") : e;
    }
    // Shown once the wallet has answered: until then this page has the only Add button.
    try {
      t = await fundBridgeIn({ vault }, t, {
        shieldedAddress: z.shieldedAddress,
        transparentAddress: z.transparentAddress,
        shieldedBalance: shielded,
        chainId: z.chainId,
        signAndSendTransaction: (tx) => z.signAndSendTransaction(tx),
      });
    } finally {
      s.upsert(t);
      await s.refresh();
    }
    setAmount("");
  };

  let action: { label: string; run?: () => void } = { label: "Add" };
  if (!z.isConnected)
    action = {
      label: "Connect NoirWallet",
      run: () => void connectZcash().catch((e: unknown) => setErr(e)),
    };
  else if (busy) action = { label: "Confirm…" };
  else if (zat && zat < POCKET_MIN_ZAT)
    action = { label: `Minimum ${formatAmount(POCKET_MIN_ZAT, ZEC_DECIMALS)}` };
  else if (zat && have !== null && zat > have) action = { label: "Not enough ZEC" };
  else if (zat)
    action = {
      label: "Add",
      run: () => {
        setBusy(true);
        setErr(null);
        add(zat)
          .catch((e: unknown) => setErr(e))
          .finally(() => setBusy(false));
      },
    };

  return (
    <Card>
      <div className="flex items-baseline justify-between gap-4">
        <Eyebrow about="pocket">Pocket</Eyebrow>
        {(pocket ?? filling) && (
          <Link
            prefetch={false}
            href={`/app/transfer?id=${pocket?.id ?? filling?.id ?? ""}`}
            className="link-accent text-sm"
          >
            {filling && !pocket ? "Filling" : "Open"}
          </Link>
        )}
      </div>
      <p className="num mt-1 text-3xl font-medium tracking-tight" data-testid="pocket-held">
        {pocket === undefined ? "…" : pocket ? formatAmount(pocket.held, ZEC_DECIMALS, 6) : "0"}
        <span className="ml-1 text-sm font-normal text-faint">ZEC</span>
      </p>
      <div className="mt-4 flex gap-2">
        {z.isConnected && (
          <input
            aria-label="Add to Pocket"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(e) => setAmount(cleanAmountInput(e.target.value))}
            placeholder="0.01"
            className="field min-w-0 flex-1 text-right"
          />
        )}
        <button
          type="button"
          className={`btn btn-ghost ${z.isConnected ? "" : "w-full"}`}
          disabled={!action.run || busy}
          onClick={action.run}
        >
          {action.label}
        </button>
      </div>
      {err !== null && (
        <div className="mt-3">
          <ErrorNotice error={err} />
        </div>
      )}
    </Card>
  );
}
