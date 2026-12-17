"use client";

import type { ReactNode } from "react";
import { useAccount } from "wagmi";
import { canBridge } from "@underpass/core";
import { network } from "@/lib/network";
import { useSession } from "@/lib/session";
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

  if (needsBridge && !canBridge(network)) {
    return (
      <Notice tone="warn">
        This is a testnet build. {network.unavailable.privacyPools} {network.unavailable.oneClick}{" "}
        Switch to the mainnet build to move funds.
      </Notice>
    );
  }
  if (!isConnected) {
    return (
      <Card className="max-w-xl">
        <p className="font-display text-xl tracking-tight">Connect a BNB Chain wallet</p>
        <p className="mt-2 text-dim">
          It signs to unlock your local vault and derive your private pool account.
        </p>
        <div className="mt-5">
          <BscButton />
        </div>
      </Card>
    );
  }
  if (!s.vault) {
    return (
      <Card className="max-w-xl">
        <p className="font-display text-xl tracking-tight">Unlock Underpass on this device</p>
        <p className="mt-2 leading-relaxed text-dim">
          Two signatures, no transactions. The first encrypts your one-time keys and transfer
          records in this browser. The second derives your Privacy Pools account. Nothing leaves
          this device.
        </p>
        <button
          type="button"
          className="btn btn-primary mt-6"
          disabled={s.unlocking}
          onClick={() => void s.unlock()}
        >
          {s.unlocking ? "Waiting for your wallet…" : "Unlock"}
        </button>
        {s.error && <p className="mt-4 text-sm text-bad">{s.error}</p>}
      </Card>
    );
  }
  return <>{children}</>;
}
