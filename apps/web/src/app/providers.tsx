"use client";

import "@rainbow-me/rainbowkit/styles.css";
import { RainbowKitProvider, lightTheme, useConnectModal } from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { allowWalletConnect, onWalletConnectQuiet } from "@/lib/lazy-walletconnect";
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

/** Said over the connect dialog, which would otherwise wait for a code that isn't coming. */
function WalletConnectNotice() {
  const [shown, setShown] = useState(false);
  useEffect(() => onWalletConnectQuiet(() => setShown(true)), []);
  if (!shown) return null;
  return (
    <div
      role="alert"
      // Above the connect dialog, which sits at the largest z-index a browser takes.
      style={{ zIndex: 2147483647 }}
      className="fixed inset-x-4 top-4 mx-auto flex max-w-sm items-start gap-3 rounded-lg border border-line bg-raised p-4 text-sm shadow-float"
    >
      <span>
        WalletConnect isn&apos;t answering. Use a wallet extension, or open Underpass in your
        wallet&apos;s browser.
      </span>
      <button
        type="button"
        aria-label="Close"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => setShown(false)}
        className="-mt-1 -mr-1 px-1 text-faint hover:text-fg"
      >
        ✕
      </button>
    </div>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider
          theme={lightTheme({
            accentColor: "#0a0a0b",
            accentColorForeground: "#ffffff",
            borderRadius: "large",
          })}
        >
          <WalletConnectOnDemand />
          <ZcashProvider>
            <SessionProvider>{children}</SessionProvider>
          </ZcashProvider>
          <WalletConnectNotice />
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
