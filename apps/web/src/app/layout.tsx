import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Underpass",
  description:
    "Earn it where everyone looks. Keep it where no one can. Spend it without a trail. Pay people on BNB Chain from shielded Zcash. No payment names your wallet, or anyone else you paid.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>
  );
}
