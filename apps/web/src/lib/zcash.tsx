"use client";

import { NoirZcashWalletAdapter } from "@rhea-finance/zcash-wallet-adapter/noir-wallet";
import { WalletProvider } from "@rhea-finance/zcash-wallet-adapter/react";
import { useState, type ReactNode } from "react";
import { network } from "./network";

export { useWallet as useZcashWallet } from "@rhea-finance/zcash-wallet-adapter/react";

export const NOIR_WALLET = "noir-zcash-wallet";

/** NoirWallet via its injected provider. WalletConnect is added once its testnet is confirmed. */
export function ZcashProvider({ children }: { children: ReactNode }) {
  const [adapters] = useState(() =>
    typeof window === "undefined"
      ? []
      : [new NoirZcashWalletAdapter({ network: network.zcash.name })],
  );
  return (
    <WalletProvider adapters={adapters} autoConnect={false}>
      {children}
    </WalletProvider>
  );
}
