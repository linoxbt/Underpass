import { getAddress, SwitchChainError, UserRejectedRequestError, type Address } from "viem";
import { ChainNotConfiguredError, createConnector, ProviderNotFoundError } from "wagmi";
import type { EvmWalletProvider } from "@dynamic-labs-sdk/evm";

/**
 * The BNB Chain wallet, connected through Dynamic and handed to wagmi as one connector.
 *
 * Dynamic's own wagmi bridge isn't used: it fails while the wallet is on another network, never
 * adds BNB Chain to a wallet that lacks it, and disconnects when the wallet switches account.
 */
export const DYNAMIC = "dynamic";

/** Which wallet was connected last, by Dynamic's key for it. */
const WALLET_KEY = "underpass:bnb-wallet";

const load = () => import("./dynamic-client");

export interface WalletChoice {
  key: string;
  name: string;
  icon: string | null;
}

/** An icon the page can show without asking another server for it, or null. */
function localIcon(icon: string | undefined): string | null {
  return icon?.startsWith("data:image/") ? icon : null;
}

/** The wallets in this browser. Call when the wallet list opens: this is what starts Dynamic. */
export async function listWallets(): Promise<WalletChoice[]> {
  const m = await load();
  m.loadSettings();
  return m.walletProviders().map((p) => ({
    key: p.key,
    name: p.metadata.displayName,
    icon: localIcon(p.metadata.icon),
  }));
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // Storage blocked: nothing is remembered.
  }
}

export function chooseWallet(key: string): void {
  chosen = key;
}

let chosen: string | null = null;
const remembered = () => storage()?.getItem(WALLET_KEY) ?? null;

/** How long a wallet gets to announce itself after a page loads. */
export const WALLET_WAIT_MS = 2_000;

/** The chosen wallet, or the remembered one. Loads nothing when there is neither. */
async function current(): Promise<EvmWalletProvider | undefined> {
  const key = chosen ?? remembered();
  if (!key) return undefined;
  const m = await load();
  const until = Date.now() + WALLET_WAIT_MS;
  for (;;) {
    const p = m.walletProvider(key);
    if (p || Date.now() >= until) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
}

const saysNo = (e: unknown) =>
  (e as { code?: unknown } | null)?.code === 4001 ||
  (e as { name?: unknown } | null)?.name === "UserRejectedError";

export function dynamicConnector() {
  return createConnector<EvmWalletProvider>((config) => {
    let listening: EvmWalletProvider | undefined;
    let detach = () => {};

    const provider = async () => {
      const p = await current();
      if (!p) throw new ProviderNotFoundError();
      return p;
    };
    const accountsOf = async (p: EvmWalletProvider): Promise<Address[]> =>
      (await p.getConnectedAddresses()).addresses.map((a) => getAddress(a));
    const chainOf = async (p: EvmWalletProvider) =>
      Number((await p.getActiveNetworkId()).networkId);

    const onAccounts = ({ addresses }: { addresses: string[] }) => {
      if (addresses.length === 0) return onGone();
      config.emitter.emit("change", { accounts: addresses.map((a) => getAddress(a)) });
    };
    const onChain = ({ networkId }: { networkId: string }) =>
      config.emitter.emit("change", { chainId: Number(networkId) });
    const onGone = () => {
      detach();
      config.emitter.emit("disconnect");
    };
    const listen = (p: EvmWalletProvider) => {
      if (listening === p) return;
      detach();
      const events = p.events;
      events?.on("accountsChanged", onAccounts);
      events?.on("networkChanged", onChain);
      events?.on("disconnected", onGone);
      listening = p;
      detach = () => {
        events?.off("accountsChanged", onAccounts);
        events?.off("networkChanged", onChain);
        events?.off("disconnected", onGone);
        listening = undefined;
        detach = () => {};
      };
    };

    const switchChain = async (chainId: number) => {
      const chain = config.chains.find((c) => c.id === chainId);
      if (!chain) throw new SwitchChainError(new ChainNotConfiguredError());
      const p = await provider();
      if (!p.switchActiveNetwork) throw new SwitchChainError(new Error("Unsupported"));
      const networkId = String(chainId);
      try {
        try {
          await p.switchActiveNetwork({ networkId });
        } catch (e) {
          if (saysNo(e) || !p.addNetwork) throw e;
          // The wallet doesn't know BNB Chain yet: offer to add it, then switch.
          const explorer = chain.blockExplorers?.default.url;
          await p.addNetwork({
            networkData: {
              blockExplorerUrls: explorer ? [explorer] : [],
              chain: "EVM",
              displayName: chain.name,
              name: chain.name,
              iconUrl: `${window.location.origin}/icon.svg`,
              nativeCurrency: { ...chain.nativeCurrency, iconUrl: "" },
              networkId,
              rpcUrls: { http: [...chain.rpcUrls.default.http] },
              testnet: chain.testnet ?? false,
            },
          });
          if ((await chainOf(p)) !== chainId) await p.switchActiveNetwork({ networkId });
        }
      } catch (e) {
        throw saysNo(e)
          ? new UserRejectedRequestError(e as Error)
          : new SwitchChainError(e as Error);
      }
      config.emitter.emit("change", { chainId });
      return chain;
    };

    return {
      id: DYNAMIC,
      name: "Dynamic",
      type: DYNAMIC,

      async connect({ chainId, isReconnecting, withCapabilities } = {}) {
        const p = await provider();
        const accounts = isReconnecting
          ? await accountsOf(p)
          : await p.connect!().then(
              (r) => r.addresses.map((a) => getAddress(a.address)),
              (e: unknown) => {
                throw saysNo(e) ? new UserRejectedRequestError(e as Error) : e;
              },
            );
        if (accounts.length === 0) throw new Error("The wallet shared no address.");
        listen(p);
        storage()?.setItem(WALLET_KEY, p.key);
        let active = await chainOf(p);
        if (chainId && chainId !== active) {
          // Declining the switch still leaves the wallet connected; the app then offers it again.
          await switchChain(chainId).then(
            (c) => (active = c.id),
            () => undefined,
          );
        }
        return {
          accounts: (withCapabilities
            ? accounts.map((address) => ({ address, capabilities: {} }))
            : accounts) as never,
          chainId: active,
        };
      },

      async disconnect() {
        detach();
        const p = await current().catch(() => undefined);
        chosen = null;
        storage()?.removeItem(WALLET_KEY);
        await p?.disconnect?.();
      },

      getAccounts: async () => accountsOf(await provider()),
      getChainId: async () => chainOf(await provider()),
      // wagmi asks on every page load. With no wallet to restore, this loads nothing.
      getProvider: async () => (await current()) as EvmWalletProvider,
      async isAuthorized() {
        const p = await current().catch(() => undefined);
        return !!p && (await accountsOf(p).catch(() => [])).length > 0;
      },
      switchChain: ({ chainId }) => switchChain(chainId),

      onAccountsChanged: (addresses) => onAccounts({ addresses }),
      onChainChanged: (chainId) => onChain({ networkId: String(Number(chainId)) }),
      onDisconnect: onGone,
    };
  });
}
