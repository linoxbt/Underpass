import type { CreateConnectorFn } from "wagmi";

/**
 * WalletConnect starts only once someone means to connect a wallet.
 *
 * wagmi asks every connector for its provider when a page loads, to restore the last wallet.
 * For WalletConnect that loads its client and opens a connection to its servers, which then
 * see the visitor's IP address and that they opened Underpass, even if they use a browser
 * extension or never connect at all. So until the connect dialog opens (or if the last wallet
 * used was a WalletConnect one, which has a session to restore), the connector says it has no
 * provider, and nothing is loaded.
 */
let wanted = false;

/** Call when the user opens the connect dialog. */
export function allowWalletConnect(): void {
  wanted = true;
}

/** Whether the wallet with this id is the one wagmi will restore on load. */
function wasLastUsed(id: string): boolean {
  try {
    return window.localStorage.getItem("wagmi.recentConnectorId") === JSON.stringify(id);
  } catch {
    return false; // Storage blocked: there is no session to restore either.
  }
}

/** How long WalletConnect gets to answer with a code to scan. */
export const WALLETCONNECT_WAIT_MS = 12_000;

const quiet = new Set<() => void>();

/** Calls back when WalletConnect was asked for a code and sent none. Returns the unsubscribe. */
export function onWalletConnectQuiet(listener: () => void): () => void {
  quiet.add(listener);
  return () => void quiet.delete(listener);
}

type UriSource = { once?: (event: "display_uri", f: () => void) => unknown };

/**
 * Runs a connection and reports when no code comes back in time. When its servers refuse this
 * site or can't be reached, WalletConnect only retries and logs: the dialog would spin forever.
 */
async function watched<T>(provider: () => Promise<unknown>, connect: () => Promise<T>): Promise<T> {
  const timer = setTimeout(() => quiet.forEach((f) => f()), WALLETCONNECT_WAIT_MS);
  const stop = () => clearTimeout(timer);
  // A restored session connects with no code, and a rejection is shown by the dialog itself.
  provider().then((p) => (p as UriSource | undefined)?.once?.("display_uri", stop), stop);
  try {
    return await connect();
  } finally {
    stop();
  }
}

/** Wraps a connector so WalletConnect stays off until it is wanted. Others pass unchanged. */
export function lazyWalletConnect(create: CreateConnectorFn): CreateConnectorFn {
  return (config) => {
    const c = create(config);
    if (c.type !== "walletConnect" || wasLastUsed(c.id)) return c;
    return {
      ...c,
      // Setup only listens for a restored session; connect() adds the same listeners itself.
      setup: () => Promise.resolve(),
      connect(params) {
        wanted = true;
        return watched(
          () => c.getProvider.call(this),
          () => c.connect.call(this, params),
        );
      },
      getProvider(params) {
        return wanted ? c.getProvider.call(this, params) : Promise.resolve(undefined);
      },
      isAuthorized() {
        return wanted ? c.isAuthorized.call(this) : Promise.resolve(false);
      },
    } as ReturnType<CreateConnectorFn>;
  };
}
