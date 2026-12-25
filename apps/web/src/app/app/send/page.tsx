"use client";

import {
  canBridge,
  checkGroup,
  formatAmount,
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
import {
  CardTitle,
  Card,
  Eyebrow,
  ErrorNotice,
  Notice,
  PageHead,
  onRadioKeys,
} from "@/components/app/ui";
import { groupPayAvailable, quoteGroup, startGroupPay } from "@/lib/flows/group";
import { TransparentRefundNeeded } from "@/lib/flows/in";
import { cleanAmountInput, fmtBnb, fmtUsdt, fmtZec, short } from "@/lib/format";
import { network } from "@/lib/network";
import { unlockLabel, useSession } from "@/lib/session";
import { useConnectZcash, useShieldedBalance, useZcashWallet } from "@/lib/zcash";

/** A row: an address and amount typed in, or an invoice read from a pasted pay link. */
type Line = { to: string; amount: string; invoice?: true; bad?: string };

const first = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0] ?? "";

type Payee = { to: string; amount: bigint; invoice?: boolean };
type Parsed = { group: Payee[] | null; problem: string | null };

/** The filled-in lines as a group, or the first thing wrong with them. */
function parseLines(lines: readonly Line[], token: GroupToken): Parsed {
  const filled = lines.filter((l) => l.to.trim() || l.amount.trim());
  if (filled.length === 0) return { group: null, problem: "Enter address" };
  const payees: Payee[] = [];
  for (const l of filled) {
    if (l.bad) return { group: null, problem: l.bad };
    const amount = parseAmount(l.amount, 18);
    if (!l.to.trim()) return { group: null, problem: "Enter address" };
    if (amount === null || amount === 0n) {
      return { group: null, problem: "Enter amount" };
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
  else if (!groupPayAvailable) action = { label: "Unavailable" };
  else if (parsed.problem) action = { label: parsed.problem };
  else if (pasteRefund && !refund.address)
    action = refund.bad
      ? { label: "Check the refund address" }
      : z.isConnected
        ? { label: "Enter refund address" }
        : {
            label: "Connect NoirWallet",
            run: () => void connectZcash().catch((e: unknown) => setErr(e)),
          };
  else if (!isConnected)
    action = openConnectModal
      ? { label: "Connect BNB wallet", run: openConnectModal }
      : { label: "Connect BNB wallet" };
  else if (chainId !== network.bsc.id)
    action = {
      label: switching ? "Switching…" : "Switch to BNB Chain",
      run: () => switchChain({ chainId: network.bsc.id }),
    };
  else if (!s.vault) action = { label: unlockLabel(s), run: () => void s.unlock() };
  else if (zat === undefined) action = { label: "One moment…" };
  else if (zat === null) action = { label: cost?.err ? "No rate" : "One moment…" };
  else if (busy) action = { label: "One moment…" };
  else if (z.isConnected && shieldedZat !== null && shieldedZat < zat)
    action = { label: "Not enough ZEC" };
  else action = { label: "Pay", run: () => start() };

  return (
    <>
      <PageHead title="Spend" about="spend" />
      <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr] lg:items-start">
        <Card>
          <CardTitle
            about="pay"
            aside={
              <div className="seg" role="radiogroup" aria-label="Pay in" onKeyDown={onRadioKeys}>
                {(["USDT", "BNB"] as const).map((x) => (
                  <button
                    key={x}
                    type="button"
                    role="radio"
                    aria-checked={token === x}
                    tabIndex={token === x ? 0 : -1}
                    disabled={x === "USDT" && hasInvoice}
                    onClick={() => setToken(x)}
                  >
                    {x}
                  </button>
                ))}
              </div>
            }
          >
            Pay
          </CardTitle>

          <ul className="grid gap-2">
            {lines.map((l, i) => (
              <li key={i} className="flex min-w-0 gap-2">
                <input
                  aria-label={`Address ${String(i + 1)}`}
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
                  placeholder="Address"
                  className={`field flex-1 ${l.invoice ? "text-ok" : ""}`}
                />
                <input
                  aria-label={`Amount ${String(i + 1)}`}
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
                  className="field w-24! shrink-0 text-right"
                />
                {(lines.length > 1 || l.invoice) && (
                  <button
                    type="button"
                    aria-label={`Remove ${String(i + 1)}`}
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
          {lines.length < MAX_GROUP_PAYEES && (
            <p className="mt-2 flex flex-wrap items-baseline gap-x-3 text-xs text-faint">
              <button
                type="button"
                onClick={() => setLines((ls) => [...ls, { to: "", amount: "" }])}
                className="text-sm underline-offset-4 hover:text-dim hover:underline"
              >
                + Address
              </button>
            </p>
          )}

          <div className="mt-5">
            <div
              className="flex gap-2"
              role="radiogroup"
              aria-label="Timing"
              onKeyDown={onRadioKeys}
            >
              {(
                [
                  [true, "Spread"],
                  [false, "Now"],
                ] as const
              ).map(([v, name]) => (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={spread === v}
                  tabIndex={spread === v ? 0 : -1}
                  onClick={() => setSpread(v)}
                  className="chip"
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          {pasteRefund && (
            <label className="mt-5 grid gap-1.5 text-sm">
              <span className="font-medium">Refund address</span>
              <input
                ref={refundInput}
                spellCheck={false}
                autoComplete="off"
                value={refundTo}
                onChange={(e) => setRefundTo(e.target.value.trim())}
                placeholder="u1…"
                className={`field ${refund.bad ? "text-bad" : ""}`}
              />
            </label>
          )}

          {askTransparent ? (
            <div className="mt-5">
              <Notice tone="warn">Refund to t-address? Public.</Notice>
              <button
                type="button"
                className="btn btn-primary mt-3 w-full"
                disabled={busy}
                onClick={() => start(true)}
              >
                Accept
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
                Other address
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary mt-6 w-full py-3"
              disabled={!action.run || busy}
              onClick={action.run}
            >
              {action.label}
            </button>
          )}
          {/* A disabled button can't be focused, so say what it is waiting for out loud. */}
          <p className="sr-only" aria-live="polite">
            {askTransparent
              ? "Refund to t-address? Public."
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

        {/* What it costs, beside the form: the ZEC to approve and the ZEC there is. */}
        <Card className="lg:sticky lg:top-24">
          <Eyebrow about="cost">Cost</Eyebrow>
          <p className="num mt-1 truncate text-4xl font-medium tracking-tight">
            {zat ? `≈ ${formatAmount(zat, ZEC_DECIMALS, 6)}` : "—"}
            <span className="ml-1 text-sm font-normal text-faint">ZEC</span>
          </p>
          <dl className="mt-6 divide-y divide-line border-t border-line text-sm">
            <div className="flex min-h-12 items-center justify-between gap-4" data-testid="kept">
              <dt className="text-dim">Kept</dt>
              <dd className="num" aria-live="polite">
                {!z.isConnected ? (
                  <button
                    type="button"
                    className="link-accent font-sans"
                    onClick={() => void connectZcash().catch((e: unknown) => setErr(e))}
                  >
                    Connect
                  </button>
                ) : shieldedZat !== null ? (
                  fmtZec(shieldedZat, 5)
                ) : balanceLate ? (
                  "—"
                ) : (
                  "…"
                )}
              </dd>
            </div>
            {parsed.group?.map((p, i) => (
              <div key={i} className="flex min-h-12 items-center justify-between gap-4">
                <dt className="num text-dim">{short(p.to)}</dt>
                <dd className="num">
                  {token === "USDT" ? fmtUsdt(p.amount) : fmtBnb(p.amount, 5)}
                </dd>
              </div>
            ))}
            {spread && n > 0 && (
              <div className="flex min-h-12 items-center justify-between gap-4">
                <dt className="text-dim">Over</dt>
                <dd className="num" data-testid="timing-note">
                  {`${spell(groupSpreadRange(n).minMs)} – ${spell(groupSpreadRange(n).maxMs)}`}
                </dd>
              </div>
            )}
          </dl>
        </Card>
      </div>
    </>
  );
}
