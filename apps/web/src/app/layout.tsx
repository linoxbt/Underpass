import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Underpass", template: "%s · Underpass" },
  description:
    "Earn it where everyone looks. Keep it where no one can. Spend it without a trail. Get paid in BNB and hold it as shielded Zcash that no one can connect to that wallet.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The app's theme switch sets data-theme; it is applied here before the first paint.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("underpass:theme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>
  );
}
