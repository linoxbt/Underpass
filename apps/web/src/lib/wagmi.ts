import { createConfig } from "wagmi";
import { dynamicConnector } from "./dynamic";
import { network } from "./network";
import { walletTransport } from "./rpc";

export const wagmiConfig = createConfig({
  // One build serves one network, so wallets are only offered that network's chain.
  chains: [network.bsc],
  connectors: [dynamicConnector()],
  // Dynamic finds the wallets in this browser.
  multiInjectedProviderDiscovery: false,
  transports: { [network.bsc.id]: walletTransport },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
