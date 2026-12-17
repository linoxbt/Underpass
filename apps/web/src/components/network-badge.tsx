import { network } from "@/lib/network";

/** Always visible, so nobody mistakes a testnet build for the real one or the reverse. */
export function NetworkBadge() {
  const mainnet = network.network === "mainnet";
  return (
    <span
      className={
        mainnet
          ? "rounded-sm border border-emerald-700 px-2 py-0.5 text-xs text-emerald-400"
          : "rounded-sm border border-amber-700 px-2 py-0.5 text-xs text-amber-400"
      }
    >
      {mainnet ? "Mainnet" : "Testnet"}
    </span>
  );
}
