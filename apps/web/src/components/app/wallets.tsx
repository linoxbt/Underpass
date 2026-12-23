"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { short } from "@/lib/format";
import { network } from "@/lib/network";
import {
  forgetZcashWallet,
  useConnectZcash,
  useZcashWallet,
  useZcashWrongNetwork,
} from "@/lib/zcash";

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
  const connectZcash = useConnectZcash();
  const wrongNetwork = useZcashWrongNetwork();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (z.isConnected) {
    return (
      <span className="relative">
        <ZecAccount
          address={z.shieldedAddress ?? z.address ?? ""}
          onDisconnect={() => {
            forgetZcashWallet();
            return z.disconnect();
          }}
        />
        {wrongNetwork && (
          <span
            role="alert"
            className="absolute top-11 right-0 w-56 rounded-lg border border-bad/40 bg-raised p-3 text-xs text-bad shadow-xl"
          >
            NoirWallet is on {wrongNetwork}. Switch it to {network.network}.
          </span>
        )}
      </span>
    );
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
          connectZcash()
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

/** Connected NoirWallet: the pill opens a menu (copy, disconnect) instead of disconnecting on click. */
function ZecAccount({
  address,
  onDisconnect,
}: {
  address: string;
  onDisconnect: () => Promise<void> | void;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={ref} className="relative">
      <Pill tone="shield" label={short(address, 5, 4)} onClick={() => setOpen((o) => !o)} />
      {open && (
        <span
          role="menu"
          className="absolute top-11 right-0 z-50 flex w-64 flex-col gap-1 rounded-xl border border-line bg-raised p-2 shadow-xl"
        >
          <span className="px-2 pt-1 pb-2 font-mono text-[11px] break-all text-dim">{address}</span>
          <button
            type="button"
            role="menuitem"
            className="rounded-lg px-2 py-2 text-left text-sm hover:bg-white/5"
            onClick={() => {
              void navigator.clipboard?.writeText(address).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
          >
            {copied ? "Copied" : "Copy address"}
          </button>
          <button
            type="button"
            role="menuitem"
            className="rounded-lg px-2 py-2 text-left text-sm text-dim hover:bg-white/5 hover:text-fg"
            onClick={() => {
              setOpen(false);
              void onDisconnect();
            }}
          >
            Disconnect
          </button>
        </span>
      )}
    </span>
  );
}
