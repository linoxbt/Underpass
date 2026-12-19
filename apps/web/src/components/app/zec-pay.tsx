"use client";

import { paymentUri, zatsToZecString } from "@underpass/core";
import encodeQR from "qr";
import { useMemo, useState } from "react";
import { short } from "@/lib/format";

/**
 * Pay a bridge in from any Zcash wallet: a ZIP-321 QR code and link with the 1Click deposit
 * address and the exact amount. The transfer notices the payment at 1Click on its own.
 */
export function ZecPay({ address, zats }: { address: string; zats: bigint }) {
  // A malformed deposit address must not take the page down; the copy buttons still work.
  const uri = useMemo(() => {
    try {
      return paymentUri(address, zats);
    } catch {
      return null;
    }
  }, [address, zats]);
  // The SVG is generated here from the URI alone, so it carries no outside markup.
  const svg = useMemo(() => (uri ? encodeQR(uri, "svg", { border: 2 }) : ""), [uri]);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (what: string, value: string) => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    });
  };
  return (
    <div className="mt-4 flex gap-4">
      <a
        href={uri ?? undefined}
        aria-label="Open in your Zcash wallet"
        className="block size-32 shrink-0 rounded-xl bg-white p-1.5 [&_svg]:size-full"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className="min-w-0 space-y-2 text-sm">
        <button
          type="button"
          className="block font-mono text-fg hover:underline"
          onClick={() => copy("amount", zatsToZecString(zats))}
        >
          {zatsToZecString(zats)} ZEC {copied === "amount" ? "· copied" : ""}
        </button>
        <button
          type="button"
          className="block font-mono text-dim hover:underline"
          onClick={() => copy("address", address)}
        >
          {short(address, 10, 8)} {copied === "address" ? "· copied" : ""}
        </button>
        <p className="text-xs text-faint">Send from a shielded balance, exact amount.</p>
      </div>
    </div>
  );
}
