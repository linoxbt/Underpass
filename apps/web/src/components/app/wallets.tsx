"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useState, type ReactNode } from "react";
import { short } from "@/lib/format";
import { NOIR_WALLET, useZcashWallet } from "@/lib/zcash";

function Pill({
  tone,
  label,
  onClick,
}: {
  tone: "public" | "shield";
  label: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 items-center gap-2 rounded-full border border-line px-3 font-mono text-xs whitespace-nowrap hover:border-line-strong"
    >
      <span
        className={`size-1.5 rounded-full ${tone === "public" ? "bg-public-light" : "bg-shield-light"}`}
      />
      {label}
    </button>
  );
}

/** BNB Chain through RainbowKit, Zcash through NoirWallet. Both live in the header. */
export function WalletButtons() {
  return (
    <div className="flex items-center gap-2">
      <BscButton />
      <ZecButton />
    </div>
  );
}

export function BscButton() {
  return (
    <ConnectButton.Custom>
      {({ account, chain, openAccountModal, openChainModal, openConnectModal, mounted }) => {
        if (!mounted) return <span className="h-9 w-20" />;
        if (!account)
          return (
            <Pill
              tone="public"
              label={
                <>
                  BNB<span className="hidden sm:inline"> wallet</span>
                </>
              }
              onClick={openConnectModal}
            />
          );
        if (chain?.unsupported)
          return <Pill tone="public" label="Wrong network" onClick={openChainModal} />;
        return (
          <Pill tone="public" label={short(account.address, 4, 4)} onClick={openAccountModal} />
        );
      }}
    </ConnectButton.Custom>
  );
}

export function ZecButton() {
  const z = useZcashWallet();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (z.isConnected) {
    const addr = z.shieldedAddress ?? z.address ?? "";
    return <Pill tone="shield" label={short(addr, 5, 4)} onClick={() => void z.disconnect()} />;
  }
  return (
    <span className="relative">
      <Pill
        tone="shield"
        label={
          busy ? (
            "…"
          ) : (
            <>
              ZEC<span className="hidden sm:inline"> wallet</span>
            </>
          )
        }
        onClick={() => {
          setBusy(true);
          setErr(null);
          z.connect(NOIR_WALLET)
            .catch((e: unknown) => setErr(e instanceof Error ? e.message : "NoirWallet not found"))
            .finally(() => setBusy(false));
        }}
      />
      {err && (
        <span className="absolute top-11 right-0 w-64 rounded-lg border border-line bg-raised p-3 text-xs text-dim shadow-xl">
          {err}. Install NoirWallet from{" "}
          <a
            className="text-shield-light underline"
            href="https://zknoir.com"
            target="_blank"
            rel="noreferrer"
          >
            zknoir.com
          </a>
          .
        </span>
      )}
    </span>
  );
}
