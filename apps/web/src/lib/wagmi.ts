import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  injectedWallet,
  metaMaskWallet,
  rabbyWallet,
  trustWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import { env } from "./env";
import { network } from "./network";
import { walletRpcUrl } from "./rpc";

const projectId = env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;

// WalletConnect-based wallets need a Reown project id. Without one, only wallets
// injected into the browser are offered, so local development works with no setup.
const wallets = projectId
  ? [injectedWallet, metaMaskWallet, rabbyWallet, trustWallet, walletConnectWallet]
  : [injectedWallet];

const connectors = connectorsForWallets([{ groupName: "BNB Chain wallets", wallets }], {
  appName: "Underpass",
  projectId: projectId ?? "unset",
});

export const wagmiConfig = createConfig({
  // One build serves one network, so wallets are only offered that network's chain.
  chains: [network.bsc],
  connectors,
  transports: { [network.bsc.id]: http(walletRpcUrl) },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
