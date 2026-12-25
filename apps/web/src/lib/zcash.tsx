"use client";

import { NoirZcashWalletAdapter } from "@rhea-finance/zcash-wallet-adapter/noir-wallet";
import { WalletStore } from "@rhea-finance/zcash-wallet-adapter/core";
import { useWallet, WalletProvider } from "@rhea-finance/zcash-wallet-adapter/react";
import { WalletSelectorModal } from "@rhea-finance/zcash-wallet-adapter/ui";
import { WalletConnectZcashWalletAdapter } from "@rhea-finance/zcash-wallet-adapter/walletconnect";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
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
  const noir = new NoirZcashWalletAdapter({ network: network.zcash.name });
  // The adapter points at an icon on rhea.finance, which this site's CSP doesn't load (and which
  // would tell that host who opened the chooser): use NoirWallet's own icon, served from here.
  Object.defineProperty(noir, "icon", { value: "/wallets/noirwallet.png" });
  const adapters = [noir];
  const projectId = env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;
  if (projectId && network.network === "mainnet") {
    const qr = new WalletConnectZcashWalletAdapter({
      projectId,
      customStoragePrefix: "underpass-zcash",
      metadata: {
        name: "Underpass",
        description:
          "Keep BNB earnings as shielded Zcash, unlinked from the wallet that earned them",
        url: window.location.origin,
        icons: [`${window.location.origin}/icon.svg`],
      },
    });
    Object.defineProperty(qr, "displayName", {
      value: "NoirWallet app or another Zcash wallet (QR code)",
    });
    return [...adapters, qr];
  }
  return adapters;
}

const ChooserCtx = createContext<(() => void) | null>(null);
const ChooserOpenCtx = createContext(false);

/** Whether the Zcash wallet chooser is open, so the app behind it can be made inert. */
export function useZcashChooserOpen(): boolean {
  return useContext(ChooserOpenCtx);
}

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

/** Where the last connected Zcash wallet is remembered, as the adapter names it. */
export const ZCASH_WALLET_KEY = "underpass:zcash-wallet";

/**
 * The adapter forgets the wallet whenever a quiet reconnect fails, and one fails whenever the
 * extension answers late or is still locked when the page loads. So a reload looked like a
 * disconnect. Here only an explicit disconnect forgets it.
 */
function rememberedStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    const ls = window.localStorage;
    return {
      ...ls,
      getItem: (k: string) => ls.getItem(k),
      setItem: (k: string, v: string) => ls.setItem(k, v),
      removeItem: () => undefined,
      clear: () => undefined,
      key: (i: number) => ls.key(i),
      get length() {
        return ls.length;
      },
    };
  } catch {
    return null;
  }
}

/** Forget the Zcash wallet: the one way the remembered choice is cleared. */
export function forgetZcashWallet() {
  try {
    window.localStorage.removeItem(ZCASH_WALLET_KEY);
  } catch {
    // Storage blocked: nothing was remembered.
  }
}

/**
 * Reconnects the last wallet on load without a prompt: the extension answers if this site is
 * still authorised, and WalletConnect restores its saved session. A quiet reconnect that
 * fails (the extension slow to inject, or locked) is retried for a minute and whenever the
 * tab comes back into focus. Disconnecting forgets it.
 */
export function ZcashProvider({ children }: { children: ReactNode }) {
  const [adapters] = useState(makeAdapters);
  const [store] = useState(() => {
    const storage = rememberedStorage();
    // Carry over the choice saved under the adapter's own key before this change.
    const old = storage?.getItem("zcash:lastConnectedWallet");
    if (old && !storage?.getItem(ZCASH_WALLET_KEY)) storage?.setItem(ZCASH_WALLET_KEY, old);
    return new WalletStore({ storage, storageKey: ZCASH_WALLET_KEY });
  });
  const [open, setOpen] = useState(false);
  // While the user is choosing, no quiet reconnect runs: NoirWallet's window closing brings this
  // tab back into focus, and a reconnect at that moment would fail beside the real connection.
  const choosing = useRef(false);
  useEffect(() => {
    choosing.current = open;
  }, [open]);
  // Focus goes back to whatever opened the chooser (a Connect button) when it closes.
  const opener = useRef<HTMLElement | null>(null);
  const choose = useCallback(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    const back = opener.current;
    opener.current = null;
    // After the app behind the chooser stops being inert, or the focus call is ignored.
    if (back) window.setTimeout(() => back.isConnected && back.focus(), 0);
  }, []);
  // The chooser closes once a wallet connects while it is open, whichever call connected it.
  useEffect(() => {
    if (!open) return;
    let was = store.currentAdapter?.isConnected ?? false;
    return store.subscribe(() => {
      const is = store.currentAdapter?.isConnected ?? false;
      if (is && !was) close();
      was = is;
    });
  }, [open, store, close]);
  useEffect(() => {
    let tries = 0;
    let busy = false;
    const retry = () => {
      if (busy || choosing.current || store.currentAdapter?.isConnected) return;
      if (!window.localStorage.getItem(ZCASH_WALLET_KEY)) return;
      busy = true;
      void store.autoConnect().finally(() => {
        busy = false;
      });
    };
    const timer = window.setInterval(() => {
      if (++tries > 12) window.clearInterval(timer);
      retry();
    }, 5_000);
    const onFocus = () => document.visibilityState === "visible" && retry();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [store]);
  return (
    <WalletProvider adapters={adapters} store={store} autoConnect>
      <ChooserCtx.Provider value={adapters.length > 1 ? choose : null}>
        <ChooserOpenCtx.Provider value={open}>{children}</ChooserOpenCtx.Provider>
        {adapters.length > 1 && (
          <WalletSelectorModal
            open={open}
            onClose={close}
            theme="dark"
            labels={{
              installed: "Ready",
              dialogDescription: "Connect the wallet that holds your shielded ZEC.",
            }}
          />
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
