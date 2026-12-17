import { env } from "@/lib/env";
import { network } from "@/lib/network";

const settings = [
  ["Archive BSC RPC", Boolean(env.NEXT_PUBLIC_BSC_RPC_URL), "Needed for note discovery"],
  ["WalletConnect project", Boolean(env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID), "Mobile wallets"],
  ["1Click API key", Boolean(env.NEXT_PUBLIC_ONE_CLICK_API_KEY), "Quotes"],
  [
    "lightwalletd endpoint",
    Boolean(env.NEXT_PUBLIC_ZCASH_LIGHTWALLETD_URL),
    "One-time t-addresses",
  ],
] as const;

/** Shows the network and which build-time settings are present, never their values. */
export function ConfigStatus() {
  return (
    <section className="rounded-md border border-line p-5">
      <h2 className="mb-3 text-sm font-semibold">Build settings</h2>
      <dl className="grid grid-cols-[auto_auto_1fr] gap-x-4 gap-y-1 text-sm">
        <div className="contents">
          <dt>Network</dt>
          <dd>{network.network}</dd>
          <dd className="text-muted">
            BNB Chain {network.bsc.id}, Zcash {network.zcash.name}
          </dd>
        </div>
        {settings.map(([label, set, purpose]) => (
          <div key={label} className="contents">
            <dt>{label}</dt>
            <dd className={set ? "text-emerald-400" : "text-muted"}>{set ? "set" : "not set"}</dd>
            <dd className="text-muted">{purpose}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
