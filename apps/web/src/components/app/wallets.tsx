"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { plainError } from "@/lib/errors";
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
  expanded,
  controls,
  mono = false,
}: {
  tone: "public" | "shield";
  mono?: boolean;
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
      className="inline-flex h-11 items-center gap-2 rounded-full bg-raised py-1 pr-3.5 pl-1.5 text-[0.8rem] font-medium whitespace-nowrap shadow-[inset_0_0_0_1px_var(--color-line-strong)] transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--color-ink)]"
    >
      <span
        aria-hidden
        className={`grid size-8 place-items-center rounded-full font-display text-[0.95rem] font-extrabold text-ink ${tone === "public" ? "bg-lilac" : "bg-lime"}`}
      >
        {tone === "public" ? "B" : "Z"}
      </span>
      <span className={mono ? "font-mono text-[0.75rem]" : ""}>{label}</span>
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
        if (!mounted) return <span className="h-11 w-24" />;
        if (!account)
          return (
            <Pill
              tone="public"
              label={
                <>
                  <span className="sm:hidden">Connect BNB</span>
                  <span className="hidden sm:inline">BNB wallet</span>
                </>
              }
              onClick={openConnectModal}
            />
          );
        if (chain?.unsupported)
          return <Pill tone="public" label="Wrong network" onClick={openChainModal} />;
        return (
          <Pill
            tone="public"
            mono
            label={short(account.address, 4, 4)}
            onClick={openAccountModal}
          />
        );
      }}
    </ConnectButton.Custom>
  );
}

function ZecButton() {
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
            "Connecting…"
          ) : (
            <>
              <span className="sm:hidden">Connect ZEC</span>
              <span className="hidden sm:inline">ZEC wallet</span>
            </>
          )
        }
        onClick={() => {
          setBusy(true);
          setErr(null);
          connectZcash()
            .catch((e: unknown) =>
              setErr(e instanceof Error ? plainError(e).text : "NoirWallet not found."),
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
      className="absolute top-11 right-0 z-50 flex w-64 items-start gap-2 rounded-lg border border-line bg-raised p-3 text-xs text-dim shadow-xl"
    >
      <span>
        {sentence}
        {missing && (
          <>
            {" "}
            Install NoirWallet from{" "}
            <a
              className="text-shield-light underline"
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
 * Connected NoirWallet: the pill discloses a small panel (copy, disconnect) instead of
 * disconnecting on click. A disclosure, not a menu: Tab moves through it like any page.
 */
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
        tone="shield"
        mono
        label={
          <>
            <span className="sr-only">Zcash wallet </span>
            {short(address, 5, 4)}
          </>
        }
        onClick={() => setOpen((o) => !o)}
        expanded={open}
        controls={panel}
      />
      {open && (
        <span
          id={panel}
          className="absolute top-13 right-0 z-50 flex w-64 flex-col gap-1 rounded-2xl border border-line bg-raised p-2 shadow-[0_20px_50px_-20px_rgb(10_10_10/0.35)]"
        >
          <span className="px-2 pt-1 pb-2 font-mono text-[11px] break-all text-dim">{address}</span>
          <button
            type="button"
            className="rounded-lg px-2 py-2 text-left text-sm hover:bg-fg/5"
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
            className="rounded-lg px-2 py-2 text-left text-sm text-dim hover:bg-fg/5 hover:text-fg"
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
