"use client";

import { useEffect, useState } from "react";
import {
  disableNotify,
  enableNotify,
  needsHomeScreen,
  NOTIFY_CHANGED,
  notifyEnabled,
  notifyNetwork,
  notifySupported,
} from "@/lib/notify";
import { useSession } from "@/lib/session";
import { UnlockInline } from "./unlock";

export function useNotifyState() {
  const [on, setOn] = useState(false);
  const [supported, setSupported] = useState(false);
  const [homeScreen, setHomeScreen] = useState(false);
  useEffect(() => {
    const read = () => {
      setOn(notifyEnabled());
      setSupported(notifySupported());
      setHomeScreen(needsHomeScreen());
    };
    read();
    window.addEventListener(NOTIFY_CHANGED, read);
    return () => window.removeEventListener(NOTIFY_CHANGED, read);
  }, []);
  return { on, supported, homeScreen };
}

/**
 * "Notify me when it's ready" for a waiting transfer, or the on/off switch on Settings.
 * Renders nothing where push can't work (testnet, or a browser without it).
 */
export function NotifyToggle({ variant }: { variant: "inline" | "setting" }) {
  const s = useSession();
  const { on, supported, homeScreen } = useNotifyState();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!notifyNetwork) return null;
  if (!supported) {
    if (!homeScreen)
      return variant === "setting" ? (
        <p className="text-sm text-faint">Not supported in this browser.</p>
      ) : null;
    return (
      <p className="text-xs text-faint">On iPhone, add Underpass to your Home Screen first.</p>
    );
  }

  const toggle = async () => {
    setBusy(true);
    setErr(null);
    try {
      if (on) await disableNotify();
      else if (s.vault) await enableNotify(s.vault, s.transfers);
      else throw new Error("Unlock first.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (variant === "inline") {
    return (
      <div className="flex flex-col items-center gap-1.5">
        {on ? (
          <p className="text-xs text-faint">
            We&apos;ll notify this device when it&apos;s ready. Open it and unlock to finish.
          </p>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void toggle()}
            className="rounded-full border border-line px-4 py-1.5 text-xs text-dim transition-colors hover:border-line-strong hover:text-fg disabled:opacity-50"
          >
            {busy ? "Turning on…" : "Notify me when it’s ready"}
          </button>
        )}
        {err && <p className="text-xs text-bad">{err}</p>}
      </div>
    );
  }

  // Turning notifications on needs the vault (the watches come from its transfers).
  if (!on && !s.vault) {
    return (
      <div className="flex items-center justify-between gap-4">
        <span className="text-sm">Notify me when a transfer is ready</span>
        <UnlockInline label="Unlock to turn on" />
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <label className="flex items-center justify-between gap-4">
        <span className="text-sm">Notify me when a transfer is ready</span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          disabled={busy}
          onClick={() => void toggle()}
          className={`relative h-6 w-11 shrink-0 rounded-full border border-line transition-colors disabled:opacity-50 ${on ? "bg-fg/80" : "bg-fg/[0.06]"}`}
        >
          <span
            className={`absolute top-0.5 size-[18px] rounded-full transition-all ${on ? "left-[22px] bg-base" : "left-0.5 bg-dim"}`}
          />
        </button>
      </label>
      <p className="text-xs text-faint">
        This device then keeps each waiting deposit&apos;s time, unencrypted, until the transfer
        moves on. Someone with the device could match it to your deposit.
      </p>
      {err && <p className="text-xs text-bad">{err}</p>}
    </div>
  );
}
