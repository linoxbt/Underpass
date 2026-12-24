"use client";

import {
  canBridge,
  checkGroup,
  formatAmount,
  GROUP_GAP,
  GROUP_MARGIN_BPS,
  GROUP_SPREAD_MARGIN_BPS,
  groupSpreadRange,
  MAX_GROUP_PAYEES,
  orchardRefundAddress,
  parseAmount,
  parsePayList,
  readInvoice,
  ZEC_DECIMALS,
  type GroupToken,
} from "@underpass/core";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAccount, useSwitchChain } from "wagmi";
import { Card, ErrorNotice, Notice, PageHead, onRadioKeys } from "@/components/app/ui";
import { groupPayAvailable, quoteGroup, startGroupPay } from "@/lib/flows/group";
import { TransparentRefundNeeded } from "@/lib/flows/in";
import { between, cleanAmountInput, fmtZec } from "@/lib/format";
import { network } from "@/lib/network";
import { useSession } from "@/lib/session";
import { useConnectZcash, useShieldedBalance, useZcashWallet } from "@/lib/zcash";
import { Roll } from "@/components/landing/roll";

/** A row: an address and amount typed in, or an invoice read from a pasted pay link. */
type Line = { to: string; amount: string; invoice?: true; bad?: string };

const first = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0] ?? "";

type Payee = { to: string; amount: bigint; invoice?: boolean };
type Parsed = { group: Payee[] | null; problem: string | null };

/** The filled-in lines as a group, or the first thing wrong with them. */
function parseLines(lines: readonly Line[], token: GroupToken): Parsed {
  const filled = lines.filter((l) => l.to.trim() || l.amount.trim());
  if (filled.length === 0) return { group: null, problem: "Add someone to pay" };
  const payees: Payee[] = [];
  for (const [i, l] of filled.entries()) {
    if (l.bad) return { group: null, problem: `Person ${String(i + 1)}: ${l.bad}` };
    const amount = parseAmount(l.amount, 18);
    if (!l.to.trim()) return { group: null, problem: `Person ${String(i + 1)}: add an address` };
    if (amount === null || amount === 0n) {
      return { group: null, problem: `Person ${String(i + 1)}: enter an amount` };
    }
    payees.push({ to: l.to, amount, ...(l.invoice ? { invoice: true } : {}) });
  }
  try {
    checkGroup(payees, token);
    return { group: payees, problem: null };
  } catch (e) {
    return { group: null, problem: first(e) };
  }
}

/** What a typed or pasted address becomes: a pay link turns into an invoice row. */
function readLine(text: string): Line {
  const to = text.trim();
  try {
    const inv = readInvoice(to, network.network, network.privacyPools?.nativeMinDepositWei ?? 0n);
    if (!inv) return { to, amount: "" };
    return { to: inv.to, amount: formatAmount(inv.amount, 18), invoice: true };
  } catch (e) {
    return { to, amount: "", bad: first(e) };
  }
}

/** A pasted list, one person per line, as rows. A pay link brings its own amount. */
function readList(text: string): Line[] {
  return parsePayList(text).map((r) => {
    const line = readLine(r.to);
    if (line.invoice || line.bad) return line;
    return { ...line, amount: r.amount, ...(r.bad ? { bad: r.bad } : {}) };
  });
}

/** "10 min" or "2.5 h", for how long spread-out payments take. */
const spell = (ms: number) =>
  ms < 90 * 60_000
    ? `${String(Math.round(ms / 60_000))} min`
    : `${String(Math.round(ms / 1_800_000) / 2)} h`;

/** A pasted refund address has no transparent fallback: it must be one 1Click refunds to. */
function parseRefund(refundTo: string): { address: string | null; bad: boolean } {
  if (!refundTo) return { address: null, bad: false };
  try {
    return { address: orchardRefundAddress(refundTo, network.network), bad: false };
  } catch {
    return { address: null, bad: true };
  }
}

/**
 * Pay a group from shielded ZEC: one approval in NoirWallet pays up to twenty people on BNB
 * Chain an exact amount each, in BNB or USDT. The ZEC lands in a private-shard account on
 * NEAR first; each person is paid from there by a 1Click solver, at a random time unless the
 * payer asks for all at once.
 */
export default function SendPage() {
  const router = useRouter();
  const s = useSession();
  const z = useZcashWallet();
  const connectZcash = useConnectZcash();
  const shielded = useShieldedBalance();
  const { isConnected, chainId } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChain, isPending: switching } = useSwitchChain();
  const [token, setToken] = useState<GroupToken>("USDT");
  const [lines, setLines] = useState<Line[]>([{ to: "", amount: "" }]);
  const [spread, setSpread] = useState(true);
  const [refundTo, setRefundTo] = useState("");
  /** The inputs a transparent-refund question was asked for; it lapses when they change. */
  const [askedFor, setAskedFor] = useState<string | null>(null);
  /** A connected NoirWallet with no shielded refund address: refunds go to a pasted one. */
  const [ownRefund, setOwnRefund] = useState(false);
  const refundInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [cost, setCost] = useState<{ key: string; zat: bigint | null; err?: string } | null>(null);
  const [retries, setRetries] = useState(0);

  const parsed = useMemo(() => parseLines(lines, token), [lines, token]);
  const hasInvoice = lines.some((l) => l.invoice);

  const refund = useMemo(() => parseRefund(refundTo), [refundTo]);

  // What the group costs today, asked again a moment after the inputs settle.
  const costKey = parsed.group
    ? `${token}|${String(spread)}|${parsed.group.map((p) => `${p.to}:${p.amount.toString()}`).join(",")}`
    : null;
  useEffect(() => {
    if (!costKey || !parsed.group || !groupPayAvailable) return;
    const group = parsed.group;
    let live = true;
    const id = setTimeout(() => {
      quoteGroup({ payees: group, token, spread })
        .then((r) => live && setCost({ key: costKey, zat: r.total }))
        .catch((e: unknown) => live && setCost({ key: costKey, zat: null, err: first(e) }));
    }, 500);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [costKey, parsed.group, token, spread, retries]);
  const zat = cost?.key === costKey ? cost.zat : undefined;
  const costErr = cost?.key === costKey ? cost.err : undefined;
  const pasteRefund = !z.isConnected || ownRefund;
  const askKey = `${costKey ?? ""}|${refundTo}|${String(pasteRefund)}`;
  const askTransparent = askedFor === askKey;
  // NoirWallet would refuse to sign more than it holds; say so before the quote is locked.
  const shieldedZat = shielded === null ? null : parseAmount(shielded, ZEC_DECIMALS);
  // NoirWallet answers the balance within seconds; past that, say so instead of a spinner.
  const [balanceLate, setBalanceLate] = useState(false);
  useEffect(() => {
    if (!z.isConnected || shielded !== null) return;
    const id = setTimeout(() => setBalanceLate(true), 15_000);
    return () => {
      clearTimeout(id);
      setBalanceLate(false);
    };
  }, [z.isConnected, shielded]);

  const start = (allowTransparentRefund = false) => {
    if (!s.vault || !parsed.group) return;
    const vault = s.vault;
    const payees = parsed.group;
    setBusy(true);
    setErr(null);
    startGroupPay(
      { vault },
      {
        payees,
        token,
        spread,
        // Refunds go to a pasted shielded address when there is one; the ZEC is sent later.
        zcash: pasteRefund ? { shieldedAddress: refund.address, transparentAddress: null } : z,
        allowTransparentRefund,
      },
    )
      .then((t) => {
        s.upsert(t);
        router.push(`/app/transfer?id=${t.id}`);
      })
      .catch((e: unknown) => {
        if (e instanceof TransparentRefundNeeded) setAskedFor(askKey);
        else setErr(e);
      })
      .finally(() => setBusy(false));
  };

  let action: { label: string; run?: () => void } = { label: "Pay" };
  const n = parsed.group?.length ?? 0;
  if (!canBridge(network)) action = { label: "Mainnet only" };
  else if (!groupPayAvailable) action = { label: "Needs NEAR's private shard" };
  else if (parsed.problem) action = { label: parsed.problem };
  else if (pasteRefund && !refund.address)
    action = refund.bad
      ? { label: "Refund needs a u1… address with Orchard" }
      : z.isConnected
        ? { label: "Paste a shielded refund address" }
        : {
            label: "Connect NoirWallet or paste a refund address",
            run: () => void connectZcash().catch((e: unknown) => setErr(e)),
          };
  else if (!isConnected)
    action = openConnectModal
      ? { label: "Connect BNB wallet to unlock", run: openConnectModal }
      : { label: "Connect BNB wallet to unlock" };
  else if (chainId !== network.bsc.id)
    action = {
      label: switching ? "Switching…" : "Switch to BNB Chain",
      run: () => switchChain({ chainId: network.bsc.id }),
    };
  else if (!s.vault)
    action = { label: s.unlocking ? "Sign in your wallet…" : "Unlock", run: () => void s.unlock() };
  else if (zat === undefined) action = { label: "Getting a price…" };
  else if (zat === null) action = { label: cost?.err ? "No price right now" : "Getting a price…" };
  else if (busy) action = { label: "Locking quote…" };
  else if (z.isConnected && shieldedZat !== null && shieldedZat < zat)
    action = { label: "Not enough shielded ZEC in NoirWallet" };
  else action = { label: `Pay ${String(n)} ${n === 1 ? "person" : "people"}`, run: () => start() };

  return (
    <>
      <PageHead title="Spend" />
      <p className="mb-4 max-w-xl text-dim">
        Pay up to {String(MAX_GROUP_PAYEES)} people on BNB Chain from the ZEC you kept, with one
        NoirWallet approval. No transaction names your wallet.
      </p>
      <div
        className="mb-6 flex max-w-xl items-baseline justify-between gap-4 rounded-2xl border border-line px-4 py-3"
        data-testid="kept"
      >
        <span className="text-sm text-faint">Kept in shielded Zcash</span>
        {z.isConnected ? (
          <span className="font-mono text-fg" aria-live="polite">
            {shieldedZat !== null ? (
              fmtZec(shieldedZat, 5)
            ) : balanceLate ? (
              <span className="text-sm text-faint">NoirWallet hasn&apos;t said yet</span>
            ) : (
              "…"
            )}
          </span>
        ) : (
          <button
            type="button"
            className="text-sm text-dim underline-offset-2 hover:text-fg hover:underline"
            onClick={() => void connectZcash().catch((e: unknown) => setErr(e))}
          >
            Connect NoirWallet to see it
          </button>
        )}
      </div>

      <Card>
        <div
          className="mb-4 flex gap-1.5"
          role="radiogroup"
          aria-label="Pay in"
          onKeyDown={onRadioKeys}
        >
          {(["USDT", "BNB"] as const).map((x) => (
            <button
              key={x}
              type="button"
              role="radio"
              aria-checked={token === x}
              tabIndex={token === x ? 0 : -1}
              disabled={x === "USDT" && hasInvoice}
              onClick={() => setToken(x)}
              className={`rounded-full px-3.5 py-1.5 text-[0.8rem] font-medium transition-colors ${token === x ? "bg-ink text-on-ink" : "bg-fg/5 text-dim hover:bg-fg/10 hover:text-fg"}`}
            >
              {x}
            </button>
          ))}
        </div>

        <ul className="grid gap-2">
          {lines.map((l, i) => (
            <li key={i} className="flex min-w-0 gap-2">
              <input
                aria-label={`Person ${String(i + 1)} address`}
                spellCheck={false}
                autoComplete="off"
                value={l.to}
                readOnly={l.invoice}
                onChange={(e) => {
                  const next = readLine(e.target.value);
                  setLines((ls) => ls.map((x, j) => (j === i ? next : x)));
                  if (next.invoice) setToken("BNB");
                }}
                onPaste={(e) => {
                  // Several lines are a list: it fills this row and the ones after it.
                  const text = e.clipboardData.getData("text");
                  if (l.invoice || !/\S\s*\n\s*\S/.test(text)) return;
                  e.preventDefault();
                  const rows = readList(text);
                  setLines((ls) => [...ls.slice(0, i), ...rows, ...ls.slice(i + 1)]);
                  if (rows.some((r) => r.invoice)) setToken("BNB");
                }}
                placeholder="0x… address or pay link"
                className={`min-w-0 flex-1 rounded-lg border bg-transparent px-3 py-2 font-mono text-sm ${l.invoice ? "border-shield-light/40 text-shield-light" : "border-line"}`}
              />
              <input
                aria-label={`Person ${String(i + 1)} amount`}
                inputMode="decimal"
                autoComplete="off"
                value={l.amount}
                readOnly={l.invoice}
                onChange={(e) =>
                  setLines((ls) =>
                    ls.map((x, j) => {
                      if (j !== i) return x;
                      // Typing an amount settles one the pasted list couldn't read.
                      const { to, invoice } = x;
                      return {
                        to,
                        amount: cleanAmountInput(e.target.value),
                        ...(invoice ? { invoice } : {}),
                        ...(x.bad && readLine(to).bad ? { bad: x.bad } : {}),
                      };
                    }),
                  )
                }
                placeholder={token === "USDT" ? "0.30" : "0.001"}
                className="w-[5.5rem] min-w-0 shrink-0 rounded-lg border border-line bg-transparent px-2 py-2 text-right font-mono text-sm"
              />
              {(lines.length > 1 || l.invoice) && (
                <button
                  type="button"
                  aria-label={`Remove person ${String(i + 1)}`}
                  onClick={() =>
                    setLines((ls) =>
                      ls.length > 1 ? ls.filter((_, j) => j !== i) : [{ to: "", amount: "" }],
                    )
                  }
                  className="px-2 text-faint hover:text-dim"
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
        {hasInvoice && (
          <p className="mt-2 text-xs text-faint">
            Invoices land in each freelancer&apos;s pool account, not a wallet.
          </p>
        )}
        {lines.length < MAX_GROUP_PAYEES && (
          <p className="mt-2 flex flex-wrap items-baseline gap-x-3 text-xs text-faint">
            <button
              type="button"
              onClick={() => setLines((ls) => [...ls, { to: "", amount: "" }])}
              className="text-sm underline-offset-4 hover:text-dim hover:underline"
            >
              + Add person
            </button>
            or paste a list: address, amount, one per line
          </p>
        )}

        <div className="mt-5">
          <div
            className="flex gap-1.5"
            role="radiogroup"
            aria-label="Timing"
            onKeyDown={onRadioKeys}
          >
            {(
              [
                [true, "Spread out"],
                [false, "All at once"],
              ] as const
            ).map(([v, name]) => (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={spread === v}
                tabIndex={spread === v ? 0 : -1}
                onClick={() => setSpread(v)}
                className={`rounded-full px-3.5 py-1.5 text-[0.8rem] font-medium transition-colors ${spread === v ? "bg-ink text-on-ink" : "bg-fg/5 text-dim hover:bg-fg/10 hover:text-fg"}`}
              >
                {name}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-dim" data-testid="timing-note">
            {spread
              ? `A random ${between(GROUP_GAP.minMs / 1000, GROUP_GAP.maxMs / 1000, " to ")} before each person, so they are harder to tie together. ${n > 0 ? `${spell(groupSpreadRange(n).minMs)} to ${spell(groupSpreadRange(n).maxMs)} in all. ` : ""}Payments go out while Underpass is open.`
              : "Everyone is paid within minutes. Someone watching can group the payments by time."}
          </p>
        </div>

        {pasteRefund && (
          <label className="mt-5 grid gap-1 text-sm">
            <span className="text-faint">
              {z.isConnected
                ? "Your shielded address, for any leftover"
                : "Paying from another Zcash wallet? Your shielded address, for any leftover"}
            </span>
            <input
              ref={refundInput}
              spellCheck={false}
              autoComplete="off"
              value={refundTo}
              onChange={(e) => setRefundTo(e.target.value.trim())}
              placeholder="u1… shielded address"
              className={`rounded-lg border border-line bg-transparent px-3 py-2 font-mono text-sm ${refund.bad ? "text-bad" : ""}`}
            />
          </label>
        )}

        <div className="mt-5 grid gap-1 border-t border-line pt-4 text-sm">
          <div className="flex justify-between">
            <span className="text-dim">You pay</span>
            <span className="font-mono">
              {zat ? `≈ ${formatAmount(zat, ZEC_DECIMALS, 6)} ZEC` : "—"}
            </span>
          </div>
          {z.isConnected && shielded !== null && (
            <div className="flex justify-between text-xs text-faint">
              <span>Shielded balance</span>
              <span className="font-mono">{shielded} ZEC</span>
            </div>
          )}
          <p className="text-xs text-faint">
            Includes {String(Number(spread ? GROUP_SPREAD_MARGIN_BPS : GROUP_MARGIN_BPS) / 100)}%
            for rate moves. Leftover comes back to you.
          </p>
        </div>

        {askTransparent ? (
          <div className="mt-5">
            <Notice tone="warn">Refunds would go to your public t-address.</Notice>
            <button
              type="button"
              className="btn mt-3 w-full"
              disabled={busy}
              onClick={() => start(true)}
            >
              <Roll>Use the transparent address for refunds</Roll>
            </button>
            <button
              type="button"
              className="btn btn-ghost mt-2 w-full"
              disabled={busy}
              onClick={() => {
                setAskedFor(null);
                setOwnRefund(true);
                // The field renders on this click; focus it once it is there.
                setTimeout(() => refundInput.current?.focus(), 0);
              }}
            >
              <Roll>Use a shielded refund address instead</Roll>
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-primary mt-5 w-full"
            disabled={!action.run || busy}
            onClick={action.run}
          >
            <Roll>{action.label}</Roll>
          </button>
        )}
        {/* A disabled button can't be focused, so say what it is waiting for out loud. */}
        <p className="sr-only" aria-live="polite">
          {askTransparent
            ? "Refunds would go to your public t-address."
            : !action.run || busy
              ? action.label
              : ""}
        </p>
        {costErr && !askTransparent && (
          <div className="mt-4">
            <ErrorNotice error={new Error(costErr)} onRetry={() => setRetries((r) => r + 1)} />
          </div>
        )}
        {err !== null && (
          <div className="mt-4">
            <ErrorNotice error={err} />
          </div>
        )}
      </Card>
    </>
  );
}
