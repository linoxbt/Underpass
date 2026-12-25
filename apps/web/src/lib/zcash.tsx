"use client";

import { NoirZcashWalletAdapter } from "@rhea-finance/zcash-wallet-adapter/noir-wallet";
import { WalletStore } from "@rhea-finance/zcash-wallet-adapter/core";
import { useWallet, WalletProvider } from "@rhea-finance/zcash-wallet-adapter/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { network } from "./network";

export { useWallet as useZcashWallet } from "@rhea-finance/zcash-wallet-adapter/react";

export const NOIR_WALLET = "noir-zcash-wallet";

/** NoirWallet, through its browser extension. */
function makeAdapters() {
  if (typeof window === "undefined") return [];
  const noir = new NoirZcashWalletAdapter({ network: network.zcash.name });
  // The adapter points at an icon on rhea.finance, which this site's CSP doesn't load: use
  // NoirWallet's own icon, served from here.
  Object.defineProperty(noir, "icon", { value: "/wallets/noirwallet.png" });
  return [noir];
}

type Hold = <T>(connect: () => Promise<T>) => Promise<T>;
const HoldCtx = createContext<Hold>((connect) => connect());

/** Connects NoirWallet. */
export function useConnectZcash(): () => Promise<void> {
  const hold = useContext(HoldCtx);
  const z = useWallet();
  return useCallback(async () => {
    await hold(() => z.connect(NOIR_WALLET));
  }, [hold, z]);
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
 * Reconnects NoirWallet on load without a prompt: the extension answers if this site is still
 * authorised. A quiet reconnect that fails (the extension slow to inject, or locked) is retried for a minute and whenever the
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
  // While the user is connecting, no quiet reconnect runs: NoirWallet's window closing brings
  // this tab back into focus, and a reconnect at that moment would fail beside the real one.
  const connecting = useRef(false);
  const hold = useCallback<Hold>(async (connect) => {
    connecting.current = true;
    try {
      return await connect();
    } finally {
      connecting.current = false;
    }
  }, []);
  useEffect(() => {
    let tries = 0;
    let busy = false;
    const retry = () => {
      if (busy || connecting.current || store.currentAdapter?.isConnected) return;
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
      <HoldCtx.Provider value={hold}>{children}</HoldCtx.Provider>
    </WalletProvider>
  );
}

/**
 * The connected Zcash wallet's shielded balance, in ZEC as the wallet reports it, or null
 * when unknown. Read when the wallet connects and every minute after.
 */
export function useShieldedBalance(): string | null {
  const z = useWallet();
  // NoirWallet reads the balance; the base adapter type doesn't declare it.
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
