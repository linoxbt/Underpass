"use client";

import type { ReactNode } from "react";
import { useAccount } from "wagmi";
import { canBridge } from "@underpass/core";
import { network } from "@/lib/network";
import { useSession } from "@/lib/session";
import { transfersOnDevice, useLockedTransferCount } from "@/lib/use-stored-transfers";
import { BscButton } from "./wallets";
import { plainError } from "@/lib/errors";
import { Card, Notice, PageHead } from "./ui";
import { Roll } from "@/components/landing/roll";

/**
 * Pages that touch funds render their body only once the vault is open. Unlocking is one
 * signature for the vault key and one for the pool account; neither sends a transaction.
 */
export function RequireUnlock({
  children,
  needsBridge = true,
  title,
}: {
  children: ReactNode;
  needsBridge?: boolean;
  /** For a page whose own title waits for the vault: shown above the prompt instead. */
  title?: string;
}) {
  const { isConnected } = useAccount();
  const s = useSession();
  const stored = useLockedTransferCount();
  // The prompt is the page's main content: a heading under the page's title, or the title.
  const head = title ? <PageHead title={title} /> : null;

  if (needsBridge && !canBridge(network)) {
    return (
      <>
        {head}
        <Notice tone="warn">Testnet build: transfers run on mainnet only.</Notice>
      </>
    );
  }
  if (!isConnected) {
    return (
      <>
        {head}
        <Card className="max-w-xl">
          <h2 className="font-display text-xl tracking-tight">Connect a BNB wallet</h2>
          <div className="mt-5">
            <BscButton />
          </div>
        </Card>
      </>
    );
  }
  if (!s.vault) {
    return (
      <>
        {head}
        <Card className="max-w-xl">
          <h2 className="font-display text-xl tracking-tight">
            {stored ? `${transfersOnDevice(stored)}` : "Unlock"}
          </h2>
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
            <Roll>
              {s.unlocking
                ? s.confirming
                  ? "Sign once more to confirm…"
                  : "Sign in your wallet…"
                : "Unlock"}
            </Roll>
          </button>
          {s.error && (
            <p className="mt-4 text-sm text-bad">{plainError(new Error(s.error)).text}</p>
          )}
        </Card>
      </>
    );
  }
  return <>{children}</>;
}

/** A compact Unlock (or Connect) control for settings that need the vault. */
export function UnlockInline({ label = "Unlock" }: { label?: string }) {
  const { isConnected } = useAccount();
  const s = useSession();
  if (!isConnected) return <BscButton />;
  return (
    <div className="grid gap-2">
      <button
        type="button"
        className="btn btn-ghost w-fit"
        disabled={s.unlocking}
        onClick={() => void s.unlock()}
      >
        <Roll>
          {s.unlocking
            ? s.confirming
              ? "Sign once more to confirm…"
              : "Sign in your wallet…"
            : label}
        </Roll>
      </button>
      {s.error && <p className="text-xs text-bad">{plainError(new Error(s.error)).text}</p>}
    </div>
  );
}
