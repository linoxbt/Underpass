"use client";

import { BnbIcon, ZecIcon } from "@/components/app/chain-icons";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useAccount, useDisconnect, useSwitchChain } from "wagmi";
import { plainError } from "@/lib/errors";
import { short } from "@/lib/format";
import { network } from "@/lib/network";
import {
  forgetZcashWallet,
  useConnectZcash,
  useZcashWallet,
  useZcashWrongNetwork,
} from "@/lib/zcash";
import { useConnectBnb } from "./connect";

function Pill({
  tone,
  label,
  onClick,
  expanded,
  controls,
  mono = false,
  compact = false,
}: {
  tone: "public" | "shield";
  mono?: boolean;
  /** Not connected yet: on a phone only the mark shows, so the header fits. */
  compact?: boolean;
  label: ReactNode;
  onClick: () => void;
  expanded?: boolean;
  controls?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      aria-controls={controls}
      className={`inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-raised pl-1.5 text-[13px] font-medium whitespace-nowrap transition hover:border-fg ${compact ? "pr-1.5 sm:pr-3.5" : "pr-3.5"}`}
    >
      {tone === "public" ? <BnbIcon size={26} /> : <ZecIcon size={26} />}
      {/* On a phone a compact pill is just its mark; the label stays for screen readers. */}
      <span
        className={`${mono ? "num text-xs" : ""} ${compact ? "sr-only sm:not-sr-only sm:whitespace-nowrap" : ""}`}
      >
        {label}
      </span>
    </button>
  );
}

/** BNB Chain through Dynamic, Zcash through NoirWallet. Both live in the header. */
export function WalletButtons() {
  return (
    <div className="flex items-center gap-1.5">
      <BscButton />
      <ZecButton />
    </div>
  );
}

export function BscButton() {
  const { address, chainId, status } = useAccount();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();
  const connect = useConnectBnb();
  // A static page can't know the wallet: hold its place until the browser has looked.
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  if (!mounted || (status === "reconnecting" && !address))
    return <span className="h-10 w-10 sm:w-28" />;
  if (!address) return <Pill tone="public" compact label="BNB wallet" onClick={connect} />;
  if (chainId !== network.bsc.id)
    return (
      <Pill
        tone="public"
        label="Wrong network"
        onClick={() => switchChain({ chainId: network.bsc.id })}
      />
    );
  return (
    <Account
      tone="public"
      name="BNB wallet"
      address={address}
      label={short(address, 4, 4)}
      onDisconnect={() => disconnect()}
    />
  );
}

function ZecButton() {
  const z = useZcashWallet();
  const connectZcash = useConnectZcash();
  const wrongNetwork = useZcashWrongNetwork();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (z.isConnected) {
    const zec = z.shieldedAddress ?? z.address ?? "";
    return (
      <span className="relative">
        <Account
          tone="shield"
          name="Zcash wallet"
          address={zec}
          label={short(zec, 5, 4)}
          onDisconnect={() => {
            forgetZcashWallet();
            return z.disconnect();
          }}
        />
        {wrongNetwork && (
          <span
            role="alert"
            className="absolute top-11 right-0 w-56 rounded-lg border border-bad/40 bg-raised p-3 text-xs text-bad shadow-float"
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
        compact
        label={busy ? "Connecting…" : "ZEC wallet"}
        onClick={() => {
          setBusy(true);
          setErr(null);
          connectZcash()
            .catch((e: unknown) =>
              setErr(e instanceof Error ? plainError(e).text : "NoirWallet not found"),
            )
            .finally(() => setBusy(false));
        }}
      />
      {err && <ZecError text={err} onClose={() => setErr(null)} />}
    </span>
  );
}

/** Why NoirWallet didn't connect, with where to get it; closes with its button or Escape. */
function ZecError({ text, onClose }: { text: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const sentence = /[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`;
  // Offer the download only when the wallet seems to be missing, not when it said no.
  const missing = /not (found|installed|detected|available)|no (zcash )?wallet|extension/i.test(
    text,
  );
  return (
    <span
      role="alert"
      className="absolute top-11 right-0 z-50 flex w-64 items-start gap-2 rounded-lg border border-line bg-raised p-3 text-xs text-dim shadow-float"
    >
      <span>
        {sentence}
        {missing && (
          <>
            {" "}
            Get NoirWallet:{" "}
            <a
              className="text-ok underline"
              href="https://zknoir.com"
              target="_blank"
              rel="noreferrer"
            >
              zknoir.com
            </a>
            .
          </>
        )}
      </span>
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="-mt-0.5 -mr-1 px-1 text-faint hover:text-fg"
      >
        ✕
      </button>
    </span>
  );
}

/**
 * A connected wallet: the pill discloses a small panel (copy, disconnect) instead of
 * disconnecting on click. A disclosure, not a menu: Tab moves through it like any page.
 */
function Account({
  tone,
  name,
  address,
  label,
  onDisconnect,
}: {
  tone: "public" | "shield";
  name: string;
  address: string;
  label: string;
  onDisconnect: () => Promise<void> | void;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const panel = useId();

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
      <Pill
        tone={tone}
        mono
        label={
          <>
            <span className="sr-only">{name} </span>
            {label}
          </>
        }
        onClick={() => setOpen((o) => !o)}
        expanded={open}
        controls={panel}
      />
      {open && (
        <span
          id={panel}
          className="absolute top-13 right-0 z-50 flex w-64 flex-col gap-1 rounded-2xl border border-line bg-raised p-2 shadow-float"
        >
          <span className="px-2 pt-1 pb-2 font-mono text-[11px] break-all text-dim">{address}</span>
          <button
            type="button"
            className="rounded-lg px-2 py-2 text-left text-sm hover:bg-soft"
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
            className="rounded-lg px-2 py-2 text-left text-sm text-dim hover:bg-soft hover:text-fg"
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
