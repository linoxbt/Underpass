import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  injectedWallet,
  metaMaskWallet,
  rabbyWallet,
  trustWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { BSC } from "@underpass/core";
import { createConfig, http } from "wagmi";
import { env } from "./env";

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
  chains: [BSC],
  connectors,
  // Falls back to viem's default BSC RPC, which is fine for balances but not for
  // the wide eth_getLogs scans note discovery needs (Phase 6).
  transports: { [BSC.id]: http(env.NEXT_PUBLIC_BSC_RPC_URL) },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
