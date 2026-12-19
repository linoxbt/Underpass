"use client";

import type { ReactNode } from "react";
import { useAccount } from "wagmi";
import { canBridge } from "@underpass/core";
import { network } from "@/lib/network";
import { useSession } from "@/lib/session";
import { transfersOnDevice, useLockedTransferCount } from "@/lib/use-stored-transfers";
import { BscButton } from "./wallets";
import { Card, Notice } from "./ui";

/**
 * Pages that touch funds render their body only once the vault is open. Unlocking is one
 * signature for the vault key and one for the pool account; neither sends a transaction.
 */
export function RequireUnlock({
  children,
  needsBridge = true,
}: {
  children: ReactNode;
  needsBridge?: boolean;
}) {
  const { isConnected } = useAccount();
  const s = useSession();
  const stored = useLockedTransferCount();

  if (needsBridge && !canBridge(network)) {
    return <Notice tone="warn">Testnet build: bridging runs on mainnet only.</Notice>;
  }
  if (!isConnected) {
    return (
      <Card className="max-w-xl">
        <p className="font-display text-xl tracking-tight">Connect a BNB wallet</p>
        <div className="mt-5">
          <BscButton />
        </div>
      </Card>
    );
  }
  if (!s.vault) {
    return (
      <Card className="max-w-xl">
        <p className="font-display text-xl tracking-tight">
          {stored ? `${transfersOnDevice(stored)}` : "Unlock"}
        </p>
        <p className="mt-1 text-sm text-dim">
          {stored ? `Unlock to see ${stored === 1 ? "it" : "them"}. ` : ""}Two signatures, no
          transactions.
        </p>
        <button
          type="button"
          className="btn btn-primary mt-6"
          disabled={s.unlocking}
          onClick={() => void s.unlock()}
        >
          {s.unlocking
            ? s.confirming
              ? "Sign once more to confirm…"
              : "Sign in your wallet…"
            : "Unlock"}
        </button>
        {s.error && <p className="mt-4 text-sm text-bad">{s.error}</p>}
      </Card>
    );
  }
  return <>{children}</>;
}
