"use client";

import { isTerminal, type Transfer } from "@underpass/core";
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
import type { Address } from "viem";
import { useAccount, useWalletClient } from "wagmi";
import type { Advance } from "./flows/common";
import { advanceBridgeIn } from "./flows/in";
import { advanceBridgeOut } from "./flows/out";
import { deriveProtocolKeys, poolKeysTypedData } from "./keys";
import { network } from "./network";
import { openPool, type PoolSession } from "./pools";
import { tryTransferLock } from "./locks";
import { loadTransfer, loadTransfers } from "./transfers";
import { Vault, vaultUnlockMessage } from "./vault";

type Live = { detail?: string; nextAt?: number };

type SessionValue = {
  owner: Address | undefined;
  vault: Vault | null;
  pool: PoolSession | null;
  unlocking: boolean;
  error: string | null;
  transfers: Transfer[];
  live: Record<string, Live>;
  unlock(): Promise<void>;
  lock(): void;
  /** Store or replace a transfer in memory after a flow action saved it to the vault. */
  upsert(t: Transfer): void;
  refresh(): Promise<void>;
};

const Ctx = createContext<SessionValue | null>(null);

/**
 * One unlock per visit: the wallet signs a fixed message for the vault key and an EIP-712
 * payload for the Privacy Pools account. Both stay in memory; leaving the page locks.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const { address } = useAccount();
  const { data: walletClient } = useWalletClient();
  const [vault, setVault] = useState<Vault | null>(null);
  const [pool, setPool] = useState<PoolSession | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [live, setLive] = useState<Record<string, Live>>({});

  const lock = useCallback(() => {
    setVault(null);
    setPool(null);
    setTransfers([]);
    setLive({});
  }, []);

  const unlock = useCallback(async () => {
    if (!address || !walletClient) {
      setError("Connect a BNB Chain wallet first.");
      return;
    }
    setUnlocking(true);
    setError(null);
    try {
      const sig = await walletClient.signMessage({
        account: address,
        message: vaultUnlockMessage(address),
      });
      const v = await Vault.open(address, sig);
      setVault(v);
      setTransfers(await loadTransfers(v));
      if (network.privacyPools) {
        const poolSig = await walletClient.signTypedData({
          account: address,
          ...poolKeysTypedData(address, network.bsc.id),
        });
        setPool(
          await openPool({
            owner: address,
            keys: deriveProtocolKeys(address, poolSig),
            walletClient,
            vault: { store: v, name: `pool/${address.toLowerCase()}` },
          }),
        );
      }
    } catch (e) {
      setError(e instanceof Error ? (e.message.split("\n")[0] ?? e.message) : String(e));
    } finally {
      setUnlocking(false);
    }
  }, [address, walletClient]);

  const upsert = useCallback((t: Transfer) => {
    setTransfers((all) =>
      [t, ...all.filter((x) => x.id !== t.id)].sort((a, b) => b.createdAt - a.createdAt),
    );
  }, []);

  const refresh = useCallback(async () => {
    if (vault) setTransfers(await loadTransfers(vault));
  }, [vault]);

  // Background runner: advance every unfinished transfer, one at a time per transfer.
  const running = useRef(new Set<string>());
  useEffect(() => {
    if (!vault || vault.owner.toLowerCase() !== address?.toLowerCase()) return;
    const timers: number[] = [];
    for (const t of transfers) {
      if (isTerminal(t) || t.step === "failed" || t.step === "draft" || running.current.has(t.id))
        continue;
      if (t.direction === "in" && t.step === "funding") continue; // waits for the user
      if (t.direction === "out" && (t.step === "rejected" || !pool)) continue;
      if (t.direction === "in" && t.step === "rejected") continue;
      const due = live[t.id]?.nextAt ?? 0;
      const delay = Math.max(0, due - Date.now());
      timers.push(
        window.setTimeout(() => {
          running.current.add(t.id);
          // One tab at a time per transfer, working from the copy in the vault: another tab
          // may have moved it on since this tab last looked.
          void tryTransferLock(t.id, async (): Promise<Advance<Transfer>> => {
            const fresh = (await loadTransfer(vault, t.id)) ?? t;
            if (fresh.updatedAt !== t.updatedAt) return { transfer: fresh };
            return fresh.direction === "out"
              ? advanceBridgeOut({ vault, pool: pool as PoolSession, owner: vault.owner }, fresh)
              : advanceBridgeIn({ vault }, fresh);
          })
            .then((r) => {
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
              upsert(r.value.transfer);
              setLive((l) => ({
                ...l,
                [t.id]: {
                  ...(r.value.detail ? { detail: r.value.detail } : {}),
                  ...(r.value.waitMs ? { nextAt: Date.now() + r.value.waitMs } : {}),
                },
              }));
            })
            .catch((e: unknown) => {
              // A step that throws outside its own handling (a vault write, say): try again later.
              setLive((l) => ({
                ...l,
                [t.id]: {
                  detail: e instanceof Error ? (e.message.split("\n")[0] ?? e.message) : String(e),
                  nextAt: Date.now() + 60_000,
                },
              }));
            })
            .finally(() => running.current.delete(t.id));
        }, delay),
      );
    }
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [transfers, vault, pool, live, upsert, address]);

  // A different wallet means a different vault and pool account: treat it as locked.
  const sameOwner = Boolean(vault && vault.owner.toLowerCase() === address?.toLowerCase());
  const value = useMemo<SessionValue>(
    () => ({
      owner: address,
      vault: sameOwner ? vault : null,
      pool: sameOwner ? pool : null,
      unlocking,
      error,
      transfers: sameOwner ? transfers : [],
      live,
      unlock,
      lock,
      upsert,
      refresh,
    }),
    [
      address,
      sameOwner,
      vault,
      pool,
      unlocking,
      error,
      transfers,
      live,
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
