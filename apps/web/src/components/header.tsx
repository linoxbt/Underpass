"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";

export function Header() {
  return (
    <header className="flex items-center justify-between border-b border-line px-6 py-4">
      <div className="flex items-baseline gap-3">
        <span className="text-lg font-semibold tracking-tight">Underpass</span>
        <span className="text-sm text-muted">BNB Chain ⇄ shielded Zcash</span>
      </div>
      <ConnectButton chainStatus="icon" showBalance={false} />
    </header>
  );
}
