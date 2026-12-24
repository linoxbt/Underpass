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
        return c.connect.call(this, params);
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
