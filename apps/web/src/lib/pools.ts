import {
  DEFAULT_CIRCUIT_MANIFEST,
  DEFAULT_IPFS_GATEWAY_URLS,
  PoolSessionBuilder,
  type ProtocolKeys,
} from "@0xbow/privacy-pools-v2-sdk";
import { numberToHex, type Address, type Hex, type WalletClient } from "viem";
import { network } from "./network";
import { sharedProver } from "./prover";
import { loadRelayer } from "./relayer";
import { bscRpcUrl } from "./rpc";
import type { Vault } from "./vault";

export type PoolSession = Awaited<ReturnType<typeof PoolSessionBuilder.create>>;
type AccountExport = Awaited<ReturnType<PoolSession["exportAccount"]>>;

/** First block with a pool deposit on BSC was 119,614,738; start scans just before it. */
const BSC_DEPLOYMENT_BLOCK = 119_500_000;

export type OpenPoolOptions = {
  owner: Address;
  keys: ProtocolKeys;
  walletClient: WalletClient;
  /** When given, the account's notes are restored from and saved to this vault entry. */
  vault?: { store: Vault; name: string };
};

/**
 * Opens a Privacy Pools session for one account. Note storage is in memory; the
 * account export lives in the encrypted vault, so nothing readable is left in the
 * browser between visits.
 */
export async function openPool(opts: OpenPoolOptions): Promise<PoolSession> {
  const pools = network.privacyPools;
  if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
  const { info } = await loadRelayer();
  const config = {
    chainId: network.bsc.id,
    rpcUrl: bscRpcUrl,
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
    circuitGatewayUrls: [...DEFAULT_IPFS_GATEWAY_URLS],
    circuitManifest: DEFAULT_CIRCUIT_MANIFEST,
  } as Parameters<typeof PoolSessionBuilder.create>[0];
  // Proofs run in a Web Worker so the page stays responsive while they compute.
  const session = await PoolSessionBuilder.fromConfig(config)
    .withGroth16Prover(sharedProver())
    .create();
  if (opts.vault) {
    const saved = await opts.vault.store.get<AccountExport>(opts.vault.name);
    if (saved) await session.importAccount(saved);
  }
  return session;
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
