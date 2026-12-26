"use client";

import type { ReactNode } from "react";
import { useAccount } from "wagmi";
import { canBridge } from "@underpass/core";
import { lineFor } from "@/components/app/about";
import { LogoMark } from "@/components/logo";
import { network } from "@/lib/network";
import { unlockLabel, useSession } from "@/lib/session";
import { transfersOnDevice, useLockedTransferCount } from "@/lib/use-stored-transfers";
import { useConnectBnb } from "./connect";
import { BscButton } from "./wallets";
import { plainError } from "@/lib/errors";
import { Notice, PageHead } from "./ui";

/**
 * What a private page shows until its owner is there: the mark, the page's name and one button,
 * which is Connect and then Unlock in the same place. Unlocking is one signature for the vault
 * key and one for the pool account; neither sends a transaction.
 */
export function LockScreen({ title, page = false }: { title: string; page?: boolean }) {
  const { isConnected, status } = useAccount();
  const connectBnb = useConnectBnb();
  const s = useSession();
  const stored = useLockedTransferCount();
  // The title of a whole page, or of one part of it.
  const Title = page ? "h1" : "h2";
  return (
    <section
      data-testid="lock-screen"
      className={`card relative grid place-items-center overflow-hidden px-6 py-16 text-center ${page ? "min-h-[min(560px,calc(100dvh-11rem))]" : "min-h-80 lg:col-span-2"}`}
    >
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(var(--color-line-strong)_1px,transparent_1.5px)] [mask-image:radial-gradient(closest-side,transparent_25%,#000)] bg-[size:14px_14px] opacity-70"
      />
      <div className="relative flex w-full max-w-xs flex-col items-center">
        <LogoMark size={76} className="rounded-[18px] shadow-card" />
        <Title className="h-section mt-7 text-3xl">{title}</Title>
        {lineFor(title.toLowerCase()) && (
          <p className="mt-2 text-sm text-balance text-dim">{lineFor(title.toLowerCase())}</p>
        )}
        {isConnected && !!stored && (
          <p className="num mt-2 text-xs text-dim">{transfersOnDevice(stored)}</p>
        )}
        {isConnected ? (
          <button
            type="button"
            className="btn btn-primary mt-7 h-12 w-full text-[15px]"
            disabled={s.unlocking}
            onClick={() => void s.unlock()}
          >
            {unlockLabel(s)}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary mt-7 h-12 w-full text-[15px]"
            onClick={connectBnb}
          >
            {/* A reload finds the wallet again by itself in a moment. */}
            {status === "reconnecting" ? "One moment…" : "Connect"}
          </button>
        )}
        {isConnected && s.error && (
          <p role="alert" className="mt-4 text-sm text-bad">
            {plainError(new Error(s.error)).text}
          </p>
        )}
      </div>
    </section>
  );
}

/** Pages that touch funds render only once the vault is open; until then, the lock screen. */
export function RequireUnlock({
  children,
  needsBridge = true,
  title,
  anyVault = false,
}: {
  children: ReactNode;
  needsBridge?: boolean;
  /** Also open for a payment made without a wallet while a connected wallet is locked. */
  anyVault?: boolean;
  /** The page's name, on the lock screen. The page draws its own heading once it is open. */
  title: string;
}) {
  const s = useSession();
  if (needsBridge && !canBridge(network)) {
    return (
      <>
        <PageHead title={title} />
        <Notice tone="warn">Mainnet only</Notice>
      </>
    );
  }
  if (!s.vault || (s.locked && !anyVault)) return <LockScreen title={title} page />;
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
        {unlockLabel(s, label)}
      </button>
      {s.error && <p className="text-xs text-bad">{plainError(new Error(s.error)).text}</p>}
    </div>
  );
}
