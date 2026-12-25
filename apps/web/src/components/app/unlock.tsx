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
        <Notice tone="warn">Mainnet only</Notice>
      </>
    );
  }
  if (!isConnected) {
    return (
      <>
        {head}
        <Card className="max-w-xl">
          <h2 className="text-lg font-semibold tracking-tight">Wallet</h2>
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
          <h2 className="text-lg font-semibold tracking-tight">
            {stored ? `${transfersOnDevice(stored)}` : "Unlock"}
          </h2>
          <button
            type="button"
            className="btn btn-primary mt-6"
            disabled={s.unlocking}
            onClick={() => void s.unlock()}
          >
            {s.unlocking ? (s.confirming ? "Sign again…" : "Sign…") : "Unlock"}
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
export function UnlockInline({
  label = "Unlock",
  primary = false,
}: {
  label?: string;
  primary?: boolean;
}) {
  const { isConnected } = useAccount();
  const s = useSession();
  if (!isConnected) return <BscButton />;
  return (
    <div className="grid gap-2">
      <button
        type="button"
        className={`btn w-fit ${primary ? "btn-primary" : "btn-ghost"}`}
        disabled={s.unlocking}
        onClick={() => void s.unlock()}
      >
        {s.unlocking ? (s.confirming ? "Sign again…" : "Sign…") : label}
      </button>
      {s.error && <p className="text-xs text-bad">{plainError(new Error(s.error)).text}</p>}
    </div>
  );
}
