"use client";

import {
  canBridge,
  checkGroup,
  formatAmount,
  MAX_GROUP_PAYEES,
  orchardRefundAddress,
  parseAmount,
  readInvoice,
  ZEC_DECIMALS,
  type GroupToken,
  type InTransfer,
} from "@underpass/core";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAccount, useSwitchChain } from "wagmi";
import { Card, ErrorNotice, Notice, PageHead } from "@/components/app/ui";
import {
  groupPayAvailable,
  POCKET_MIN_ZAT,
  quoteGroup,
  startGroupPay,
  startPocket,
} from "@/lib/flows/group";
import { TransparentRefundNeeded } from "@/lib/flows/in";
import { cleanAmountInput } from "@/lib/format";
import { network } from "@/lib/network";
import { useSession } from "@/lib/session";
import { useConnectZcash, useShieldedBalance, useZcashWallet } from "@/lib/zcash";

/** A row: an address and amount typed in, or an invoice read from a pasted pay link. */
type Line = { to: string; amount: string; invoice?: true; bad?: string };

const first = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0] ?? "";

type Payee = { to: string; amount: bigint; invoice?: boolean };
type Parsed = { group: Payee[] | null; problem: string | null };

/** The filled-in lines as a group, or the first thing wrong with them. */
function parseLines(lines: readonly Line[]): Parsed {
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
    checkGroup(payees);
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
 * Pay a group from shielded ZEC: one approval in NoirWallet pays up to five people on BNB
 * Chain an exact amount each, in BNB or USDT. The ZEC lands in a private-shard account on
 * NEAR first; each person is paid from there by a 1Click solver.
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
  const [mode, setMode] = useState<"people" | "pocket">("people");
  const [pocketZec, setPocketZec] = useState("");
  const [token, setToken] = useState<GroupToken>("USDT");
  const [lines, setLines] = useState<Line[]>([{ to: "", amount: "" }]);
  const [refundTo, setRefundTo] = useState("");
  const [askTransparent, setAskTransparent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [cost, setCost] = useState<{ key: string; zat: bigint | null; err?: string } | null>(null);

  const parsed = useMemo(() => parseLines(lines), [lines]);
  const hasInvoice = lines.some((l) => l.invoice);

  const refund = useMemo(() => parseRefund(refundTo), [refundTo]);

  // What the group costs today, asked again a moment after the inputs settle.
  const costKey = parsed.group
    ? `${token}|${parsed.group.map((p) => `${p.to}:${p.amount.toString()}`).join(",")}`
    : null;
  useEffect(() => {
    if (!costKey || !parsed.group || !groupPayAvailable) return;
    const group = parsed.group;
    let live = true;
    const id = setTimeout(() => {
      quoteGroup({ payees: group, token })
        .then((r) => live && setCost({ key: costKey, zat: r.total }))
        .catch((e: unknown) => live && setCost({ key: costKey, zat: null, err: first(e) }));
    }, 500);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [costKey, parsed.group, token]);
  const pocketZat = parseAmount(pocketZec, ZEC_DECIMALS);
  const pocketProblem =
    pocketZat === null || pocketZat === 0n
      ? "Enter an amount"
      : pocketZat < POCKET_MIN_ZAT
        ? `At least ${formatAmount(POCKET_MIN_ZAT, ZEC_DECIMALS)} ZEC`
        : null;
  const zat = mode === "pocket" ? pocketZat : cost?.key === costKey ? cost.zat : undefined;

  const start = (allowTransparentRefund = false) => {
    if (!s.vault) return;
    const vault = s.vault;
    const zcash = z.isConnected ? z : { shieldedAddress: refund.address, transparentAddress: null };
    let started: Promise<InTransfer>;
    if (mode === "pocket") {
      if (!pocketZat) return;
      started = startPocket({ vault }, { amountZec: pocketZat, zcash, allowTransparentRefund });
    } else {
      if (!parsed.group) return;
      started = startGroupPay(
        { vault },
        { payees: parsed.group, token, zcash, allowTransparentRefund },
      );
    }
    setBusy(true);
    setErr(null);
    started
      .then((t) => {
        s.upsert(t);
        router.push(`/app/bridge?dir=in&t=${t.id}`);
      })
      .catch((e: unknown) => {
        if (e instanceof TransparentRefundNeeded) setAskTransparent(true);
        else setErr(e);
      })
      .finally(() => setBusy(false));
  };

  let action: { label: string; run?: () => void } = { label: "Pay" };
  const n = parsed.group?.length ?? 0;
  if (!canBridge(network)) action = { label: "Mainnet only" };
  else if (!groupPayAvailable) action = { label: "Needs NEAR's private shard" };
  else if (mode === "people" && parsed.problem) action = { label: parsed.problem };
  else if (mode === "pocket" && pocketProblem) action = { label: pocketProblem };
  else if (!z.isConnected && !refund.address)
    action = refund.bad
      ? { label: "Refund needs a u1… address with Orchard" }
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
  else if (mode === "pocket") action = { label: "Fill Pocket", run: () => start() };
  else action = { label: `Pay ${String(n)} ${n === 1 ? "person" : "people"}`, run: () => start() };

  const set = (i: number, change: Partial<Line>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...change } : l)));

  return (
    <>
      <PageHead title="Pay" />
      <p className="mb-6 max-w-xl text-dim">
        {mode === "pocket"
          ? "Shielded ZEC held for you on NEAR's private shard, spent when you choose."
          : `Up to ${String(MAX_GROUP_PAYEES)} people or invoices on BNB Chain, one NoirWallet approval.`}
      </p>

      <div className="mb-4 flex gap-1.5" role="tablist" aria-label="Pay">
        {(
          [
            ["people", "People"],
            ["pocket", "Pocket"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`rounded-full border px-3 py-1 text-sm transition-colors ${mode === m ? "border-shield-light/60 text-shield-light" : "border-line text-faint hover:text-dim"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <Card>
        {mode === "pocket" ? (
          <>
            <p className="mb-4 text-sm text-dim">
              Keep ZEC on NEAR&apos;s private shard. Spend it later into the pool, to someone on BNB
              Chain, or back to Zcash.
            </p>
            <label className="grid gap-1 text-sm">
              <span className="text-faint">Fill with</span>
              <div className="flex items-center gap-2">
                <input
                  aria-label="Pocket amount"
                  inputMode="decimal"
                  autoComplete="off"
                  value={pocketZec}
                  onChange={(e) => setPocketZec(cleanAmountInput(e.target.value))}
                  placeholder="0.02"
                  className="min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 py-2 text-right font-mono text-sm"
                />
                <span className="font-mono text-sm text-faint">ZEC</span>
              </div>
            </label>
          </>
        ) : (
          <>
            <div className="mb-4 flex gap-1.5" role="radiogroup" aria-label="Pay in">
              {(["USDT", "BNB"] as const).map((x) => (
                <button
                  key={x}
                  type="button"
                  role="radio"
                  aria-checked={token === x}
                  disabled={x === "USDT" && hasInvoice}
                  onClick={() => setToken(x)}
                  className={`rounded-full border px-3 py-1 font-mono text-xs transition-colors ${token === x ? "border-shield-light/60 text-shield-light" : "border-line text-faint hover:text-dim"}`}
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
                    placeholder="0x… address or pay link"
                    className={`min-w-0 flex-1 rounded-lg border bg-transparent px-3 py-2 font-mono text-sm ${l.invoice ? "border-shield-light/40 text-shield-light" : "border-line"}`}
                  />
                  <input
                    aria-label={`Person ${String(i + 1)} amount`}
                    inputMode="decimal"
                    autoComplete="off"
                    value={l.amount}
                    readOnly={l.invoice}
                    onChange={(e) => set(i, { amount: cleanAmountInput(e.target.value) })}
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
              <button
                type="button"
                onClick={() => setLines((ls) => [...ls, { to: "", amount: "" }])}
                className="mt-2 text-sm text-faint underline-offset-4 hover:text-dim hover:underline"
              >
                + Add person
              </button>
            )}
          </>
        )}

        {!z.isConnected && (
          <label className="mt-5 grid gap-1 text-sm">
            <span className="text-faint">Without NoirWallet: your refund address</span>
            <input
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
            {mode === "pocket"
              ? "What you don't spend comes back to you when you empty it."
              : "Includes 3% for rate moves. Leftover comes back to you."}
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
              Use the transparent address for refunds
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-primary mt-5 w-full"
            disabled={!action.run || busy}
            onClick={action.run}
          >
            {action.label}
          </button>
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
