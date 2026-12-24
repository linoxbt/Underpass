import { network } from "@/lib/network";

/**
 * Always visible, so nobody mistakes a testnet build for the real one or the reverse. On a
 * phone, a mainnet build shows only its dot, to leave the header room for the wallet buttons;
 * a testnet build still says so in words.
 */
export function NetworkBadge() {
  const mainnet = network.network === "mainnet";
  return (
    <span
      title={mainnet ? "Mainnet" : "Testnet"}
      className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[0.72rem] font-semibold ${
        mainnet ? "bg-lime text-moss" : "bg-ember text-ink"
      }`}
    >
      <span className={`size-1.5 rounded-full ${mainnet ? "bg-moss" : "bg-ink"}`} />
      <span className="hidden sm:inline">{mainnet ? "Mainnet" : "Testnet"}</span>
      {mainnet ? (
        <span className="sr-only sm:hidden">Mainnet</span>
      ) : (
        <span className="sm:hidden">Test</span>
      )}
    </span>
  );
}
