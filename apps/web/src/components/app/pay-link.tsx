"use client";

import type { InTransfer } from "@underpass/core";
import encodeQR from "qr";
import { useMemo, useState } from "react";
import { payLinkUrl } from "@/lib/flows/in";

/**
 * The receiver's pay link, to share with whoever pays. It names a one-time address and an
 * amount, nothing else; anyone holding it can pay it, once.
 */
export function PayLinkShare({ t }: { t: InTransfer }) {
  const url = useMemo(() => {
    try {
      return payLinkUrl(t);
    } catch {
      return null;
    }
  }, [t]);
  // The SVG is generated here from the link alone, so it carries no outside markup.
  const svg = useMemo(() => (url ? encodeQR(url, "svg", { border: 2 }) : ""), [url]);
  const [copied, setCopied] = useState(false);
  if (!url) return null;
  const copy = () =>
    void navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  return (
    <div className="mt-4 flex gap-4">
      <div
        aria-label="Pay link QR code"
        role="img"
        className="block size-32 shrink-0 rounded-xl bg-white p-1.5 [&_svg]:size-full"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className="min-w-0 space-y-2 text-sm">
        <button type="button" className="btn btn-primary w-full" onClick={copy}>
          {copied ? "Copied" : "Copy pay link"}
        </button>
        {canShare && (
          <button
            type="button"
            className="btn w-full"
            onClick={() => void navigator.share({ url }).catch(() => undefined)}
          >
            Share
          </button>
        )}
        <p className="text-xs text-faint">
          They pay in ZEC from NoirWallet or any Zcash wallet. It lands in your pool account, not in
          a wallet anyone can see. Keep this device: it holds the key.
        </p>
      </div>
    </div>
  );
}
