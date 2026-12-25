"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { ConnectProvider } from "@/components/app/connect";
import { SessionProvider } from "@/lib/session";
import { wagmiConfig } from "@/lib/wagmi";
import { ZcashProvider } from "@/lib/zcash";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <ZcashProvider>
          <SessionProvider>
            <ConnectProvider>{children}</ConnectProvider>
          </SessionProvider>
        </ZcashProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
