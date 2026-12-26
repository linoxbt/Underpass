"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useAccount } from "wagmi";
import { useSession } from "@/lib/session";
import { Header } from "@/components/site/header";
import { WalletButtons } from "./wallets";

/** The inner app: the site's header with the app's pages and wallets in it, and the page. */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // A reload keeps the address while the wallet reconnects, so the menu does not blink.
  const { address } = useAccount();
  const { device } = useSession();
  return (
    <div className="app-root flex min-h-dvh flex-col bg-base text-fg">
      <Header wallet={<WalletButtons />} connected={address !== undefined} activity={device} />
      <main className="mx-auto w-full max-w-[84rem] flex-1 px-4 py-10 sm:px-5 sm:py-12">
        <div key={pathname} className="animate-rise">
          {children}
        </div>
      </main>
    </div>
  );
}
