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
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[0.68rem] tracking-[0.12em] uppercase ${
        mainnet ? "border-shield/60 text-shield-light" : "border-ember/60 text-ember-light"
      }`}
    >
      <span className={`size-1.5 rounded-full ${mainnet ? "bg-shield-light" : "bg-ember-light"}`} />
      <span className="hidden sm:inline">{mainnet ? "Mainnet" : "Testnet"}</span>
      {mainnet ? (
        <span className="sr-only sm:hidden">Mainnet</span>
      ) : (
        <span className="sm:hidden">Test</span>
      )}
    </span>
  );
}
