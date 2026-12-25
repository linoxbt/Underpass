import { createDynamicClient, initializeClient } from "@dynamic-labs-sdk/client";
import { getWalletProviderRegistry } from "@dynamic-labs-sdk/client/core";
import { addEIP6963Extension } from "@dynamic-labs-sdk/evm/eip6963";
import { addEvmWindowInjectedExtension } from "@dynamic-labs-sdk/evm/window-injected";
import type { EvmWalletProvider } from "@dynamic-labs-sdk/evm";
import { env } from "./env";

/**
 * Dynamic, set up so that it learns as little as possible. This file is loaded only once someone
 * opens the wallet list, or on load when they connected through it before (see dynamic.ts).
 *
 * - Its usage logs are off.
 * - Wallets connect without Dynamic's sign-in, and are never added to its account list: adding
 *   one posts the wallet's address to Dynamic's servers.
 * - Its email wallets are off. They sign with random numbers, so the same message gets a
 *   different signature each time, and the vault key is made from a signature.
 */

/** Dynamic's id for this app. It is public: every page that uses Dynamic carries its own. */
const ENVIRONMENT_ID =
  env.NEXT_PUBLIC_DYNAMIC_ENVIRONMENT_ID ?? "7892aa12-1ce9-4577-bd5e-a64f2c7b5362";

const client = createDynamicClient({
  environmentId: ENVIRONMENT_ID,
  autoInitialize: false,
  instrumentation: { enabled: false },
  metadata: { name: "Underpass", universalLink: window.location.origin },
});
addEIP6963Extension(client);
addEvmWindowInjectedExtension(client);

let settings: Promise<void> | undefined;

/**
 * Loads this app's settings from Dynamic. A browser wallet needs none of them, so connecting
 * never waits for this and still works when Dynamic's servers don't answer.
 */
export function loadSettings(): void {
  settings ??= initializeClient(client).catch(() => undefined);
}

export function walletProviders(): EvmWalletProvider[] {
  return getWalletProviderRegistry(client)
    .listProviders()
    .filter((p): p is EvmWalletProvider => p.chain === "EVM" && !!p.connect);
}

export function walletProvider(key: string): EvmWalletProvider | undefined {
  return walletProviders().find((p) => p.key === key);
}
