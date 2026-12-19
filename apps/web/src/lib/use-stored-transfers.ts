"use client";

import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { useSession } from "./session";
import { storedTransferCount } from "./vault";

/** Transfers this wallet has on this device while the vault is locked; null when unknown. */
export function useLockedTransferCount(): number | null {
  const { address } = useAccount();
  const s = useSession();
  const [seen, setSeen] = useState<{ owner: string; n: number } | null>(null);
  const locked = !s.vault;
  useEffect(() => {
    if (!address || !locked) return;
    let live = true;
    storedTransferCount(address)
      .then((n) => {
        if (live) setSeen({ owner: address, n });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [address, locked]);
  return address && locked && seen?.owner === address ? seen.n : null;
}

export function transfersOnDevice(n: number): string {
  return `${String(n)} transfer${n === 1 ? "" : "s"} on this device`;
}
