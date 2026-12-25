"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useAccount } from "wagmi";
import { Header } from "@/components/site/header";
import { useZcashChooserOpen } from "@/lib/zcash";
import { WalletButtons } from "./wallets";

/** The inner app: the site's header with the app's pages and wallets in it, and the page. */
export function AppShell({ children }: { children: ReactNode }) {
  // The Zcash wallet chooser is a modal: while it is open the page behind it is inert.
  const chooser = useZcashChooserOpen();
  const pathname = usePathname();
  // A reload keeps the address while the wallet reconnects, so the menu does not blink.
  const { address } = useAccount();
  return (
    <div className="app-root flex min-h-dvh flex-col bg-base text-fg">
      <Header wallet={<WalletButtons />} connected={address !== undefined} inert={chooser} />
      <main
        inert={chooser}
        className="mx-auto w-full max-w-[84rem] flex-1 px-4 py-10 sm:px-5 sm:py-12"
      >
        <div key={pathname} className="animate-rise">
          {children}
        </div>
      </main>
    </div>
  );
}
