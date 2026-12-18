import type { ReactNode } from "react";
import { AppShell } from "@/components/app/shell";
import { Providers } from "../providers";

/**
 * Wallets, the vault session and the Zcash adapter load only inside the app. The landing page
 * ships none of that code and opens no wallet or RPC connection.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Providers>
      <AppShell>{children}</AppShell>
    </Providers>
  );
}
