"use client";

import { NoirZcashWalletAdapter } from "@rhea-finance/zcash-wallet-adapter/noir-wallet";
import { useWallet, WalletProvider } from "@rhea-finance/zcash-wallet-adapter/react";
import { WalletSelectorModal } from "@rhea-finance/zcash-wallet-adapter/ui";
import { WalletConnectZcashWalletAdapter } from "@rhea-finance/zcash-wallet-adapter/walletconnect";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { env } from "./env";
import { network } from "./network";

export { useWallet as useZcashWallet } from "@rhea-finance/zcash-wallet-adapter/react";

export const NOIR_WALLET = "noir-zcash-wallet";

/**
 * NoirWallet through its browser extension and, on mainnet with a Reown project id, through
 * WalletConnect (a QR code for the phone app). The adapter's WalletConnect transport only
 * serves Zcash mainnet.
 */
function makeAdapters() {
  if (typeof window === "undefined") return [];
  const adapters = [new NoirZcashWalletAdapter({ network: network.zcash.name })];
  const projectId = env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;
  if (projectId && network.network === "mainnet") {
    return [
      ...adapters,
      new WalletConnectZcashWalletAdapter({
        projectId,
        customStoragePrefix: "underpass-zcash",
        metadata: {
          name: "Underpass",
          description: "Private bridge between BNB Chain and shielded Zcash",
          url: window.location.origin,
          icons: [`${window.location.origin}/icon.svg`],
        },
      }),
    ];
  }
  return adapters;
}

const ChooserCtx = createContext<(() => void) | null>(null);

/**
 * Connects a Zcash wallet: the NoirWallet extension directly when it is the only transport,
 * otherwise a chooser that also offers a WalletConnect QR code for the phone app.
 */
export function useConnectZcash(): () => Promise<void> {
  const openChooser = useContext(ChooserCtx);
  const z = useWallet();
  return useCallback(async () => {
    if (openChooser) openChooser();
    else await z.connect(NOIR_WALLET);
  }, [openChooser, z]);
}

/**
 * Reconnects the last wallet on load without a prompt: the extension answers if this site is
 * still authorised, and WalletConnect restores its saved session. Disconnecting forgets it.
 */
export function ZcashProvider({ children }: { children: ReactNode }) {
  const [adapters] = useState(makeAdapters);
  const [open, setOpen] = useState(false);
  const choose = useCallback(() => setOpen(true), []);
  return (
    <WalletProvider adapters={adapters} autoConnect>
      <ChooserCtx.Provider value={adapters.length > 1 ? choose : null}>
        {children}
        {adapters.length > 1 && (
          <WalletSelectorModal open={open} onClose={() => setOpen(false)} theme="dark" />
        )}
      </ChooserCtx.Provider>
    </WalletProvider>
  );
}

/**
 * The connected Zcash wallet's shielded balance, in ZEC as the wallet reports it, or null
 * when unknown. Read when the wallet connects and every minute after.
 */
export function useShieldedBalance(): string | null {
  const z = useWallet();
  // Both NoirWallet transports read the balance; the base adapter type doesn't declare it.
  const adapter = z.currentAdapter as
    (object & { getBalance?: () => Promise<{ shielded: string }> }) | null;
  const [balance, setBalance] = useState<{ for: unknown; zec: string } | null>(null);
  useEffect(() => {
    const getBalance = adapter?.getBalance?.bind(adapter);
    if (!z.isConnected || !adapter || !getBalance) return;
    let live = true;
    const read = () =>
      getBalance()
        .then((b) => live && setBalance({ for: adapter, zec: b.shielded }))
        .catch(() => undefined);
    void read();
    const timer = window.setInterval(() => void read(), 60_000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [z.isConnected, adapter]);
  return z.isConnected && balance?.for === adapter ? balance.zec : null;
}

/**
 * The other Zcash network's name when NoirWallet is connected on it, or null. A testnet
 * wallet on the mainnet build (or the reverse) would refund and pay on the wrong chain.
 */
export function useZcashWrongNetwork(): string | null {
  const z = useWallet();
  if (!z.isConnected || !z.chainId) return null;
  return z.chainId === `zcash:${network.network}` ? null : z.chainId.replace("zcash:", "");
}
