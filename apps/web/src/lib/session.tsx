"use client";

import {
  canAutoRetry,
  isDelegatedEoaCode,
  isTerminal,
  WAITS_FOR_USER,
  type Transfer,
} from "@underpass/core";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { size, type Address } from "viem";
import { useAccount, useConfig, useWalletClient } from "wagmi";
import { watchAccount } from "wagmi/actions";
import type { Advance } from "./flows/common";
import { draftMayHaveDeposited } from "./flows/draft";
import { network } from "./network";
import { NOTIFY_CHANGED, renewNotify, syncWatches, watchKey } from "./notify";
import type { PoolSession } from "./pools";
import { ensureDeviceVault, moveVault, openDeviceVault } from "./device-vault";
import { tryTransferLock } from "./locks";
import { plainError } from "./errors";
import { loadTransfer, loadTransfers, pausedTransfers, resumeTransfer } from "./transfers";
import {
  clearLegacyUnlocks,
  forgetUnlocks,
  hasRememberedUnlock,
  pruneUnlockKeys,
  recallVaultUnlock,
  rememberVaultUnlock,
  touchUnlockKey,
} from "./unlock-cache";
import { guardVault } from "./vault-guard";
import {
  signaturesMatch,
  UnstableSignatureError,
  Vault,
  vaultExists,
  vaultUnlockMessage,
} from "./vault";

/** The SDK-bound half of the session, loaded on first use (see session-sdk). */
const sdk = () => import("./session-sdk");

type Live = {
  /** Held until the pool account is opened again: `unlock()` asks for that signature. */
  sign?: true;
  detail?: string;
  nextAt?: number;
};

/** The shortest gap between two runs of one transfer's step. */
const MIN_STEP_GAP_MS = 3_000;

type SessionValue = {
  owner: Address | undefined;
  /** The open vault: the connected wallet's, or this browser's own (see `device`). */
  vault: Vault | null;
  /** The open vault is this browser's own, holding payments made without a BNB wallet. */
  device: boolean;
  /** A BNB wallet is connected and its vault is still to be unlocked. */
  locked: boolean;
  /** The vault to pay from, making this browser's own when none is open. Asks for nothing. */
  openForPay(): Promise<Vault>;
  pool: PoolSession | null;
  /**
   * The vault is open but the pool account isn't: after a reload the pool signature is asked
   * for again, when it is needed. `unlock()` asks for it alone.
   */
  poolLocked: boolean;
  unlocking: boolean;
  /** `unlocking` after a reload: the tab reopens the vault itself and the wallet asks nothing. */
  restoring: boolean;
  /** The wallet is asked for the same signature a second time, to check it signs the same. */
  confirming: boolean;
  error: string | null;
  transfers: Transfer[];
  live: Record<string, Live>;
  /** Transfers restored from a backup that this browser hasn't been told to run yet. */
  paused: ReadonlySet<string>;
  resume(id: string): Promise<void>;
  unlock(): Promise<void>;
  lock(): void;
  /** Store or replace a transfer in memory after a flow action saved it to the vault. */
  upsert(t: Transfer): void;
  refresh(): Promise<void>;
};

const POOL_LOCKED_DETAIL = "Sign to continue";

const Ctx = createContext<SessionValue | null>(null);

/**
 * One unlock per tab: the wallet signs a fixed message for the vault key and an EIP-712
 * payload for the Privacy Pools account. A reload in the same tab reopens the vault without
 * asking again (see unlock-cache); the pool signature is never kept, so the wallet is asked
 * for it again when the pool is next needed. Closing the tab, Lock or another wallet locks it.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const { address } = useAccount();
  const { data: walletClient } = useWalletClient();
  const [vault, setVault] = useState<Vault | null>(null);
  /**
   * Whose vault is open: the connected wallet's, or this browser's own, which holds payments
   * made without a BNB wallet (see device-vault).
   */
  const [device, setDevice] = useState(false);
  const device$ = useRef(false);
  const [pool, setPool] = useState<PoolSession | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [live, setLive] = useState<Record<string, Live>>({});
  const [paused, setPaused] = useState<ReadonlySet<string>>(new Set());

  // Bumped by every lock: work started before it may no longer write to the vault.
  const epoch$ = useRef(0);

  const close = useCallback(() => {
    epoch$.current++;
    device$.current = false;
    setDevice(false);
    setVault(null);
    setPool(null);
    setTransfers([]);
    setLive({});
    setPaused(new Set());
    // Loaded on demand: confidential.ts pulls in the Privacy Pools SDK, which most pages don't need.
    // If it was never loaded there is nothing to clear; if it was, this resolves to that instance.
    void import("./confidential").then((m) => m.clearConfidentialSessions()).catch(() => undefined);
    void sdk()
      .then((m) => m.closeOneTimePools())
      .catch(() => undefined);
  }, []);

  const lock = useCallback(() => {
    void forgetUnlocks();
    close();
  }, [close]);

  // Signatures older builds kept in plain text go on load, and so do keys of closed tabs.
  useEffect(() => {
    clearLegacyUnlocks();
    void pruneUnlockKeys();
  }, []);

  // A different wallet means a different vault and pool account: lock rather than keep the
  // old one's keys in memory.
  const config = useConfig();
  useEffect(
    () =>
      watchAccount(config, {
        onChange(account, prev) {
          if (account.address?.toLowerCase() === prev.address?.toLowerCase()) return;
          // A reload connects from nothing: only leaving a wallet forgets its unlock.
          // This browser's own vault belongs to no wallet, so its payments carry on.
          if (device$.current) void forgetUnlocks();
          else if (prev.address) lock();
          else close();
        },
      }),
    [config, lock, close],
  );

  const unlocking$ = useRef(false);
  /**
   * With `restoreOnly`, reopens the vault from this tab's sealed signature and asks the wallet
   * for nothing; without it, asks for what is missing (the vault signature, the pool one).
   */
  const open = useCallback(
    async (restoreOnly: boolean) => {
      if (!address || !walletClient) {
        if (!restoreOnly) setError("Connect a BNB Chain wallet first.");
        return;
      }
      if (unlocking$.current) return;
      unlocking$.current = true;
      setRestoring(restoreOnly);
      setUnlocking(true);
      setError(null);
      try {
        // Keys come from signatures, so the signature must be the same on every visit. A smart
        // contract wallet (EIP-1271) can't promise that; an EIP-7702 delegated account can.
        const m = await sdk();
        const code = await m.walletPublicClient.getCode({ address });
        if (code && code !== "0x" && !isDelegatedEoaCode(code)) {
          throw new Error(
            "This wallet is a smart contract. Underpass needs a regular wallet (an EOA) whose " +
              "signatures are the same every time.",
          );
        }
        // Already unlocked for this wallet (say the pool signature was declined): only the pool
        // step is left.
        let epoch = epoch$.current;
        let v =
          vault && !device && vault.owner.toLowerCase() === address.toLowerCase() ? vault : null;
        if (!v) {
          // A first vault in this browser: ask twice and compare, before anything is stored.
          // A wallet that signs differently each time would lock its owner out on the next visit.
          const fresh = !(await vaultExists(address));
          const signVault = () =>
            walletClient.signMessage({ account: address, message: vaultUnlockMessage(address) });
          const kept = fresh ? null : await recallVaultUnlock(address);
          if (!kept && restoreOnly) return;
          const sig = kept ?? (await signVault());
          if (size(sig) !== 65) throw new Error("The wallet returned a non-standard signature.");
          if (fresh) {
            setConfirming(true);
            const again = await signVault();
            setConfirming(false);
            if (!signaturesMatch(sig, again)) throw new UnstableSignatureError();
          }
          const opened = await Vault.open(address, sig);
          // Locked while the wallet was asked: this unlock no longer counts.
          if (epoch !== epoch$.current) return;
          // Kept only once the vault opened with it, so a reload never reuses a bad signature.
          if (!kept) await rememberVaultUnlock(address, sig);
          // Payments made before a BNB wallet was there move into its vault, each once the
          // step it is in has finished. What can't move now stays and moves at the next unlock.
          const own = await openDeviceVault().catch(() => null);
          if (own) await moveVault(own, opened).catch(() => undefined);
          if (epoch !== epoch$.current) return;
          epoch = ++epoch$.current;
          const mine = epoch;
          v = guardVault(opened, () => mine === epoch$.current);
          device$.current = false;
          setDevice(false);
          setLive({});
          setVault(v);
          setTransfers(await loadTransfers(v));
          setPaused(await pausedTransfers(v));
        }
        // A reload reopens the vault only: the pool signature is asked for when it is needed.
        if (restoreOnly) return;
        if (network.privacyPools && !pool) {
          const signPool = () =>
            walletClient.signTypedData({
              account: address,
              ...m.poolKeysTypedData(address, network.bsc.id),
            });
          const poolSig = await signPool();
          if (size(poolSig) !== 65)
            throw new Error("The wallet returned a non-standard signature.");
          const keys = m.deriveProtocolKeys(address, poolSig);
          // The pool keys must be the ones this vault was set up with, or notes deposited now
          // could not be spent later. The first time, sign twice and keep a fingerprint.
          const print = m.protocolKeysFingerprint(keys);
          const saved = await v.get<string>(m.POOL_KEY_CHECK);
          if (saved === undefined) {
            setConfirming(true);
            const again = await signPool();
            setConfirming(false);
            if (m.protocolKeysFingerprint(m.deriveProtocolKeys(address, again)) !== print) {
              throw new UnstableSignatureError();
            }
            await v.put(m.POOL_KEY_CHECK, print);
          } else if (saved !== print) {
            throw new m.PoolKeyMismatchError();
          }
          const opened = await m.openPool({
            owner: address,
            keys,
            walletClient,
            vault: { store: v, name: `pool/${address.toLowerCase()}` },
            ownAccount: true,
          });
          if (epoch !== epoch$.current) return;
          setPool(opened);
        }
      } catch (e) {
        // A failed restore asks nothing and says nothing: the Unlock button is still there.
        if (!restoreOnly) setError(e instanceof Error ? e.message : String(e));
      } finally {
        unlocking$.current = false;
        setConfirming(false);
        setUnlocking(false);
        setRestoring(false);
      }
    },
    [address, walletClient, vault, device, pool],
  );

  const unlock = useCallback(() => open(false), [open]);

  // A reload in the same tab: reopen the vault from the sealed signature, no wallet prompt.
  useEffect(() => {
    if (!address || !walletClient || (vault && !device)) return;
    if (!hasRememberedUnlock(address)) return;
    const t = window.setTimeout(() => void open(true), 0);
    return () => window.clearTimeout(t);
  }, [address, walletClient, vault, device, open]);

  /** Puts this browser's own vault to use, unless a wallet's opened in the meantime. */
  const adopt = useCallback(async (v: Vault): Promise<Vault | null> => {
    const epoch = epoch$.current;
    const guarded = guardVault(v, () => epoch === epoch$.current);
    const [stored, held] = await Promise.all([loadTransfers(guarded), pausedTransfers(guarded)]);
    if (epoch !== epoch$.current) return null;
    device$.current = true;
    setDevice(true);
    setVault(guarded);
    setTransfers(stored);
    setPaused(held);
    return guarded;
  }, []);

  // Payments made without a BNB wallet carry on by themselves on every visit.
  useEffect(() => {
    if (vault) return;
    let off = false;
    void openDeviceVault()
      .then(async (v) => {
        if (!v || off || (await v.list("transfer/")).length === 0 || off) return;
        await adopt(v);
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [vault, adopt]);

  // While the vault is open, keep this tab's unlock key from expiring.
  useEffect(() => {
    if (!vault) return;
    const id = window.setInterval(() => void touchUnlockKey(), 60 * 60_000);
    return () => window.clearInterval(id);
  }, [vault]);

  const upsert = useCallback((t: Transfer) => {
    setTransfers((all) =>
      [t, ...all.filter((x) => x.id !== t.id)].sort((a, b) => b.createdAt - a.createdAt),
    );
    // A changed transfer runs at once: after the user accepts a quote, say, it shouldn't
    // sit out the rest of the wait set for the old state. The runner sets its own wait
    // again right after it calls this.
    setLive((m) => {
      const cur = m[t.id];
      if (!cur) return m;
      // A finished transfer keeps no live line: "Waiting for the ASP…" would outlive the exit.
      if (isTerminal(t)) {
        const rest = { ...m };
        delete rest[t.id];
        return rest;
      }
      if (!cur.nextAt) return m;
      return { ...m, [t.id]: { ...cur, nextAt: 0 } };
    });
  }, []);

  const refresh = useCallback(async () => {
    if (!vault) return;
    setTransfers(await loadTransfers(vault));
    setPaused(await pausedTransfers(vault));
  }, [vault]);

  const resume = useCallback(
    async (id: string) => {
      if (!vault) return;
      await resumeTransfer(vault, id);
      setPaused(await pausedTransfers(vault));
    },
    [vault],
  );

  const usable = Boolean(vault && (device || vault.owner.toLowerCase() === address?.toLowerCase()));

  /** The vault to pay from: the open one, or this browser's own. Never asks for a signature. */
  const openForPay = useCallback(async (): Promise<Vault> => {
    if (vault && usable) return vault;
    const v = await adopt(await ensureDeviceVault());
    if (!v) throw new Error("Your wallet changed. Press Pay again.");
    return v;
  }, [vault, usable, adopt]);

  // Background runner: advance every unfinished transfer, one at a time per transfer.
  const running = useRef(new Set<string>());
  useEffect(() => {
    if (!vault || !usable) return;
    const timers: number[] = [];
    for (const t of transfers) {
      // Terminal steps and steps that wait for the user (a draft, a rejected deposit, a note
      // sitting in the pool, a failure) have nothing for the runner to do.
      // A draft whose deposit the wallet may have sent is the exception: the runner looks
      // for it on-chain (reads only), so it is adopted without the user asking.
      const lookingForDeposit = draftMayHaveDeposited(t);
      if (isTerminal(t) || running.current.has(t.id)) continue;
      // So is a failure in a step that only reads: it resumes without the user (canAutoRetry).
      // A bridge-in note with an address to deliver to exits on its own (one-step delivery).
      const delivering = t.direction === "in" && t.step === "in_pool" && !!t.facts.deliverTo;
      if (WAITS_FOR_USER.includes(t.step) && !lookingForDeposit && !delivering && !canAutoRetry(t))
        continue;
      if (paused.has(t.id)) continue;
      // The pool signature isn't kept across reloads; `shown` below says why this one waits.
      if (t.direction === "out" && !pool) continue;
      const due = live[t.id]?.nextAt ?? 0;
      const delay = Math.max(0, due - Date.now());
      timers.push(
        window.setTimeout(() => {
          running.current.add(t.id);
          // One tab at a time per transfer, working from the copy in the vault: another tab
          // may have moved it on since this tab last looked.
          const epoch = epoch$.current;
          void tryTransferLock(t.id, async (): Promise<Advance<Transfer> | null> => {
            const fresh = await loadTransfer(vault, t.id);
            // Archived or deleted since this tab loaded it: nothing left to run.
            if (!fresh) return null;
            if (fresh.updatedAt !== t.updatedAt) return { transfer: fresh };
            if (epoch !== epoch$.current) return { transfer: fresh };
            const m = await sdk();
            return fresh.direction === "out"
              ? m.advanceBridgeOut(
                  // Waiting transfers share one note discovery per pass.
                  { vault, pool: pool as PoolSession, owner: vault.owner, refreshReuseMs: 20_000 },
                  fresh,
                )
              : m.advanceBridgeIn({ vault }, fresh);
          })
            .then((r) => {
              // Locked meanwhile: nothing from this step belongs on screen.
              if (epoch !== epoch$.current) return;
              if (r.busy) {
                setLive((l) => ({
                  ...l,
                  [t.id]: {
                    detail: "Another Underpass tab is working on this transfer",
                    nextAt: Date.now() + 30_000,
                  },
                }));
                return;
              }
              const step = r.value;
              if (step === null) {
                setTransfers((all) => all.filter((x) => x.id !== t.id));
                setLive((l) => {
                  const rest = { ...l };
                  delete rest[t.id];
                  return rest;
                });
                return;
              }
              upsert(step.transfer);
              // A step can start other transfers (the next part of a split): run those too.
              for (const c of step.created ?? []) upsert(c);
              if (isTerminal(step.transfer)) return;
              // A step that names no wait still pauses briefly, so a step that keeps returning
              // without progress can't spin.
              setLive((l) => ({
                ...l,
                [t.id]: {
                  ...(step.detail ? { detail: step.detail } : {}),
                  nextAt: Date.now() + Math.max(step.waitMs ?? 0, MIN_STEP_GAP_MS),
                },
              }));
            })
            .catch((e: unknown) => {
              if (epoch !== epoch$.current) return;
              // A step that throws outside its own handling (a vault write, say): try again later.
              setLive((l) => ({
                ...l,
                [t.id]: {
                  detail: `${plainError(e).text} Retrying in a minute.`,
                  nextAt: Date.now() + 60_000,
                },
              }));
            })
            .finally(() => running.current.delete(t.id));
        }, delay),
      );
    }
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [transfers, vault, usable, pool, live, paused, upsert]);

  // A discarded draft whose deposit reached the chain after all comes back, so its funds
  // aren't left in the pool unseen. Checked on unlock and every 10 minutes.
  useEffect(() => {
    if (!vault) return;
    const run = () =>
      void sdk()
        .then((m) => m.reviveDiscardedDeposits(vault))
        .then((back) => back.forEach(upsert))
        .catch(() => undefined);
    run();
    const id = window.setInterval(run, 10 * 60_000);
    return () => window.clearInterval(id);
  }, [vault, upsert]);

  // Keep this device's ready-notification watches in step with the unlocked transfers, and
  // again every 10 minutes for deposits the ASP hadn't listed yet. Locked means unknown, so a
  // lock leaves the watches alone.
  const vaultOwner = vault?.owner;
  const vault$ = useRef(vault);
  useEffect(() => {
    vault$.current = vault;
  }, [vault]);
  const transfers$ = useRef(transfers);
  useEffect(() => {
    transfers$.current = transfers;
  }, [transfers]);
  const watching = watchKey(transfers);
  useEffect(() => {
    if (!vaultOwner || !usable) return;
    const run = () => {
      const v = vault$.current;
      if (v) void syncWatches(v, transfers$.current).catch(() => undefined);
    };
    run();
    const id = window.setInterval(run, 10 * 60_000);
    window.addEventListener(NOTIFY_CHANGED, run);
    return () => {
      window.clearInterval(id);
      window.removeEventListener(NOTIFY_CHANGED, run);
    };
  }, [vaultOwner, usable, watching]);

  // The notification subscription is renewed on its own schedule, whether or not anything is
  // watched and whether or not the vault is open, so renewals say nothing about transfers.
  useEffect(() => {
    const run = () => void renewNotify().catch(() => undefined);
    run();
    const id = window.setInterval(run, 60 * 60_000);
    return () => window.clearInterval(id);
  }, []);

  // A different wallet means a different vault and pool account: treat it as locked.
  const sameOwner = usable;
  const poolLocked = sameOwner && !device && !pool && Boolean(network.privacyPools);
  // An out transfer the runner would move, held only because the pool account isn't open
  // (after a reload): its line says so.
  const shown = useMemo(() => {
    if (!poolLocked) return live;
    const held = transfers.filter(
      (t) =>
        t.direction === "out" &&
        !isTerminal(t) &&
        !paused.has(t.id) &&
        (!WAITS_FOR_USER.includes(t.step) || canAutoRetry(t)),
    );
    if (held.length === 0) return live;
    const out = { ...live };
    for (const t of held) out[t.id] = { detail: POOL_LOCKED_DETAIL, sign: true };
    return out;
  }, [poolLocked, live, transfers, paused]);
  const value = useMemo<SessionValue>(
    () => ({
      owner: address,
      vault: sameOwner ? vault : null,
      device: sameOwner && device,
      locked: Boolean(address) && !(sameOwner && !device),
      openForPay,
      pool: sameOwner ? pool : null,
      poolLocked,
      unlocking,
      restoring,
      confirming,
      error,
      transfers: sameOwner ? transfers : [],
      live: shown,
      paused,
      resume,
      unlock,
      lock,
      upsert,
      refresh,
    }),
    [
      paused,
      resume,
      address,
      sameOwner,
      device,
      openForPay,
      vault,
      pool,
      unlocking,
      restoring,
      confirming,
      error,
      transfers,
      shown,
      poolLocked,
      unlock,
      lock,
      upsert,
      refresh,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession outside SessionProvider");
  return v;
}

/** What an Unlock button says: "Sign…" only while the wallet is really asking. */
export function unlockLabel(
  s: { unlocking: boolean; restoring: boolean; confirming: boolean },
  idle = "Unlock",
): string {
  if (!s.unlocking) return idle;
  if (s.restoring) return "One moment…";
  return s.confirming ? "Sign again…" : "Sign…";
}
