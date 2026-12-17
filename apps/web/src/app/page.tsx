import { ConfigStatus } from "@/components/config-status";
import { DirectionCard } from "@/components/direction-card";
import { Header } from "@/components/header";
import { NetworkBadge } from "@/components/network-badge";
import { network } from "@/lib/network";

const BRIDGE_OUT = [
  "Deposit into the Privacy Pools BNB pool",
  "Wait for ASP approval and the anonymity-set gate",
  "Withdraw through the relayer into a NEAR Intents swap",
  "Receive ZEC on a one-time t-address and shield it",
] as const;

const BRIDGE_IN = [
  "Fund a NEAR Intents quote from shielded ZEC",
  "Receive exactly one pool denomination on a one-time BSC address",
  "Deposit it into the pool for your account",
] as const;

// Both directions need the pool and a 1Click swap, so they share the same blockers.
const blockedBy = [network.unavailable.privacyPools, network.unavailable.oneClick].filter(
  (reason): reason is string => reason !== undefined,
);

export default function Home() {
  return (
    <>
      <Header badge={<NetworkBadge />} />
      <main className="mx-auto flex max-w-4xl flex-col gap-8 px-6 py-10">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Move value between BNB Chain and shielded Zcash.
          </h1>
          <p className="max-w-2xl text-muted">
            Nobody can tell which BSC wallet funds which Zcash wallet. That a bridge happened is
            still public; who is on each side is not.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <DirectionCard
            title="Bridge out"
            route="BNB pool → NEAR Intents → shielded ZEC"
            steps={BRIDGE_OUT}
            availableIn="phase 9"
            blockedBy={blockedBy}
          />
          <DirectionCard
            title="Bridge in"
            route="shielded ZEC → NEAR Intents → BNB pool"
            steps={BRIDGE_IN}
            availableIn="phase 11"
            blockedBy={blockedBy}
          />
        </div>
        <ConfigStatus />
      </main>
    </>
  );
}
