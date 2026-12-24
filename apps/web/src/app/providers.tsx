"use client";

import "@rainbow-me/rainbowkit/styles.css";
import { RainbowKitProvider, darkTheme, useConnectModal } from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { allowWalletConnect } from "@/lib/lazy-walletconnect";
import { SessionProvider } from "@/lib/session";
import { wagmiConfig } from "@/lib/wagmi";
import { ZcashProvider } from "@/lib/zcash";

/** WalletConnect may start once the connect dialog has been opened, not before. */
function WalletConnectOnDemand() {
  const { connectModalOpen } = useConnectModal();
  useEffect(() => {
    if (connectModalOpen) allowWalletConnect();
  }, [connectModalOpen]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={darkTheme({ accentColor: "#e8b04b", borderRadius: "small" })}>
          <WalletConnectOnDemand />
          <ZcashProvider>
            <SessionProvider>{children}</SessionProvider>
          </ZcashProvider>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
