import {
  DEFAULT_CIRCUIT_MANIFEST,
  LiFiSwapQuoteProvider,
  PoolSessionBuilder,
  ViemRPCInteractor,
  type ProtocolKeys,
} from "@0xbow/privacy-pools-v2-sdk";
import { createPublicClient, numberToHex, type Address, type Hex, type WalletClient } from "viem";
import { loadPoolActivity, type PoolActivity } from "./asp";
import { network } from "./network";
import { sharedProver } from "./prover";
import { loadRelayer } from "./relayer";
import { bscRpcUrl, poolAccountRpcUrl, poolAccountTransport, readTransport } from "./rpc";
import type { Vault } from "./vault";

export type PoolSession = Awaited<ReturnType<typeof PoolSessionBuilder.create>>;
type AccountExport = Awaited<ReturnType<PoolSession["exportAccount"]>>;

/**
 * Where the browser downloads the circuits. The SDK fetches `${gateway}/${cid}` and checks each
 * file against the manifest's SHA-256, so a gateway can only serve the right bytes or fail.
 * Its default, ipfs.io, now answers path requests with 429 or a redirect, so the files the
 * three flows use (deposit, ragequit, transact_1x1) are served from this site's /circuits;
 * two public gateways stay as fallbacks.
 */
export function circuitGatewayUrls(origin = globalThis.location?.origin): string[] {
  const fallbacks = ["https://gateway.pinata.cloud/ipfs", "https://ipfs.filebase.io/ipfs"];
  return origin ? [`${origin}/circuits`, ...fallbacks] : fallbacks;
}

/**
 * The SDK's shipped manifest with each SHA-256 pin written as 0x-hex. SDK 1.1.0 ships the
 * digests bare, but its own config schema only accepts 0x-prefixed hex, so passing the
 * manifest as is fails with "Invalid builder config: circuitManifest.deposit.wasmSha256". The
 * download check strips the prefix before comparing, so the pinned digests are unchanged.
 */
export const CIRCUIT_MANIFEST: typeof DEFAULT_CIRCUIT_MANIFEST = Object.fromEntries(
  Object.entries(DEFAULT_CIRCUIT_MANIFEST).map(([name, entry]) => [
    name,
    Object.fromEntries(
      Object.entries(entry).map(([k, v]) => [
        k,
        k.endsWith("Sha256") && typeof v === "string" && !v.startsWith("0x") ? `0x${v}` : v,
      ]),
    ),
  ]),
) as typeof DEFAULT_CIRCUIT_MANIFEST;

/** LI.FI through this site's proxy; none outside a browser page. */
export function lifiApiUrl(origin = globalThis.location?.origin): string | null {
  return origin ? `${origin}/api/lifi` : null;
}

/** First block with a pool deposit on BSC was 119,614,738; start scans just before it. */
const BSC_DEPLOYMENT_BLOCK = 119_500_000;

export type OpenPoolOptions = {
  owner: Address;
  keys: ProtocolKeys;
  walletClient: WalletClient;
  /** When given, the account's notes are restored from and saved to this vault entry. */
  vault?: { store: Vault; name: string };
  /** Set for the user's own account, not for one-time ones: see `poolAccountRpcUrl`. */
  ownAccount?: boolean;
};

/**
 * Opens a Privacy Pools session for one account. Note storage is in memory; the
 * account export lives in the encrypted vault, so nothing readable is left in the
 * browser between visits.
 */
export async function openPool(opts: OpenPoolOptions): Promise<PoolSession> {
  const pools = network.privacyPools;
  if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
  const [{ info, details }, seeds] = await Promise.all([loadRelayer(), leafSeeds()]);
  const config = {
    chainId: network.bsc.id,
    rpcUrl: opts.ownAccount ? poolAccountRpcUrl : bscRpcUrl,
    ownerAddress: opts.owner,
    deployment: {
      poolAddress: pools.contracts.poolVault,
      entrypointAddress: pools.contracts.entrypoint,
      keystoreAddress: pools.contracts.keystore,
      aspRegistryAddress: pools.contracts.aspRegistry,
      relaySwapsAddress: pools.contracts.relaySwaps,
    },
    deploymentBlock: numberToHex(network.bsc.id === 56 ? BSC_DEPLOYMENT_BLOCK : 0),
    persistentStorage: { type: "memory" },
    walletInteractor: { type: "viem", walletClient: opts.walletClient },
    protocolKeys: opts.keys,
    relayers: [info],
    aspUrl: pools.aspUrl,
    circuitGatewayUrls: circuitGatewayUrls(),
    circuitManifest: CIRCUIT_MANIFEST,
    stateLeafCacheSeed: seeds.state,
    keystoreLeafCacheSeed: seeds.keystore,
  } as Parameters<typeof PoolSessionBuilder.create>[0];
  // Proofs run in a Web Worker so the page stays responsive while they compute.
  // The SDK's own RPC client is a bare URL with no fallback; this one retries and falls back.
  // The SDK pins its own viem copy, so its client type differs nominally from ours.
  const publicClient = createPublicClient({
    chain: network.bsc,
    transport: opts.ownAccount ? poolAccountTransport : readTransport,
  }) as unknown as ConstructorParameters<typeof ViemRPCInteractor>[0]["publicClient"];
  const rpc = new ViemRPCInteractor({ publicClient });
  const builder = PoolSessionBuilder.fromConfig(config)
    .withRpcInteractor(rpc)
    .withGroth16Prover(sharedProver())
    // The relayer's own details name the ppUSDT router its yield withdrawals go through, so
    // `session.yieldFor(ppUSDT)` is set up from them; lib/yield.ts checks it is the pinned one.
    .withRelayerDetails(details);
  const lifi = lifiApiUrl();
  // Withdraw-and-swap quotes come from LI.FI through this site's /api/lifi, so LI.FI sees
  // the server, not the user's IP, next to the recipient and amount.
  if (lifi) builder.withSwapQuoteProvider(new LiFiSwapQuoteProvider({ apiUrl: lifi }));
  const session = await builder.create();
  if (opts.vault) {
    const saved = await opts.vault.store.get<AccountExport>(opts.vault.name);
    if (saved) await session.importAccount(saved);
  }
  return session;
}

/**
 * The pool's tree leaves from the ASP snapshot. Without them the SDK rebuilds both trees
 * from the deployment block with getLogs, which public BSC nodes no longer serve: they keep
 * only recent history. With them it reads just the blocks since the snapshot. A wrong leaf
 * can only make a proof fail on chain, never move funds, and without a snapshot the SDK
 * falls back to reading the chain as before.
 */
async function leafSeeds(): Promise<PoolActivity["seeds"]> {
  const none = { state: undefined, keystore: undefined };
  if (network.bsc.id !== 56) return none;
  try {
    return (await loadPoolActivity()).seeds;
  } catch {
    return none;
  }
}

export async function savePool(session: PoolSession, vault: { store: Vault; name: string }) {
  await vault.store.put(vault.name, await session.exportAccount());
}

/** Registers the account's keystore if needed; deposits and withdrawals need it. */
export async function ensureKeystore(session: PoolSession): Promise<Hex[]> {
  if (await session.isKeystoreRegistered()) return [];
  const receipts = await session.registerKeystore();
  return receipts.map((r) => r.txHash as Hex);
}

export type PoolNote = AccountExport["notes"][number];

/**
 * The account's notes with their current status. Discovery answers ASP status from the
 * published association set, so polling it asks the ASP nothing about this account.
 */
export async function poolNotes(session: PoolSession): Promise<PoolNote[]> {
  return (await session.exportAccount()).notes;
}

export async function findNote(session: PoolSession, commitment: string) {
  const want = commitment.toLowerCase();
  return (await poolNotes(session)).find((n) => n.commitment.toLowerCase() === want);
}
