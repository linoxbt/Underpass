import { DEPLOYMENTS, SEPOLIA_CHAIN_ID } from "@0xbow/privacy-pools-v2-sdk";
import { getNetworkConfig } from "@underpass/core";
import { createPublicClient, formatEther, http, type Address, type Chain } from "viem";
import { sepolia } from "viem/chains";
import { errorMessage, getJson } from "../lib/http";
import type { LiveCheck, LiveCheckContext } from "../types";

/**
 * `Entrypoint.assets` fragment, copied from the SDK's ENTRYPOINT_ABI. SDK 1.1.0 declares that
 * export in its types but leaves it out of the runtime bundle, so importing it fails.
 */
const ENTRYPOINT_ASSETS_ABI = [
  {
    type: "function",
    name: "assets",
    stateMutability: "view",
    inputs: [{ name: "_asset", type: "address" }],
    outputs: [
      {
        name: "config_",
        type: "tuple",
        components: [
          { name: "enabled", type: "bool" },
          { name: "minAmount", type: "uint256" },
          { name: "vettingFeeBPS", type: "uint256" },
          { name: "maxRelayFee", type: "uint256" },
        ],
      },
    ],
  },
] as const;

const mainnet = getNetworkConfig("mainnet");
const pools = mainnet.privacyPools;
if (!pools) throw new Error("mainnet config has no Privacy Pools deployment");

/** viem's default thirdweb RPCs stalled from the check host; publicnode answered reliably. */
const DEFAULT_RPC = {
  bsc: "https://bsc-rpc.publicnode.com",
  sepolia: "https://ethereum-sepolia-rpc.publicnode.com",
} as const;

function bscRpc(ctx: LiveCheckContext): string {
  return ctx.env.LIVE_BSC_RPC_URL ?? DEFAULT_RPC.bsc;
}

function bscClient(ctx: LiveCheckContext) {
  return createPublicClient({
    chain: mainnet.bsc,
    transport: http(bscRpc(ctx), { timeout: 20_000, retryCount: 1 }),
  });
}

async function missingCode(chain: Chain, rpcUrl: string, addresses: Record<string, Address>) {
  const client = createPublicClient({
    chain,
    transport: http(rpcUrl, { timeout: 20_000, retryCount: 1 }),
  });
  const missing: string[] = [];
  for (const [name, address] of Object.entries(addresses)) {
    const code = await client.getCode({ address });
    if (!code || code === "0x") missing.push(`${name} ${address}`);
  }
  return missing;
}

type RelayerDetails = {
  chains: {
    id: number;
    name: string;
    contracts: Record<string, string>;
    swapsSupported?: boolean;
    assets: { address: string; ticker: string; fixedFeeAmount?: string; feeBPS?: string }[];
    maxSwapValueWei?: string;
  }[];
};

export const q2Sdk: LiveCheck = {
  id: "q2",
  question: "Can you get the Privacy Pools v2 SDK this week?",
  async run() {
    const npm = (await getJson("https://registry.npmjs.org/@0xbow%2fprivacy-pools-v2-sdk")) as {
      "dist-tags": { latest: string };
      license?: string;
      time: Record<string, string>;
    };
    const latest = npm["dist-tags"].latest;
    return {
      status: "pass",
      detail:
        `Yes: @0xbow/privacy-pools-v2-sdk ${latest} is on npm (MIT), built from the public ` +
        "0xbow-io/privacy-pools-v2-monorepo. It bundles GPL-3.0 snarkjs and circomlibjs at runtime.",
      evidence: { latest, license: npm.license, published: npm.time[latest] },
    };
  },
};

export const infraRelayer: LiveCheck = {
  id: "infra.relayer",
  question: "Does the 0xbow relayer serve BNB Chain with the contracts Underpass expects?",
  async run() {
    const details = (await getJson(`${pools.relayerUrl}/v1/details`)) as RelayerDetails;
    const bsc = details.chains.find((c) => c.id === mainnet.bsc.id);
    const chainIds = details.chains.map((c) => `${String(c.id)} ${c.name}`);
    if (!bsc)
      return { status: "fail", detail: "The relayer lists no BNB Chain.", evidence: { chainIds } };
    const expected: Record<string, string> = {
      entrypoint: pools.contracts.entrypoint,
      poolVault: pools.contracts.poolVault,
      relay: pools.contracts.privacyPoolRelay,
      relaySwaps: pools.contracts.relaySwaps,
    };
    const mismatched = Object.entries(expected).filter(
      ([key, address]) => bsc.contracts[key]?.toLowerCase() !== address.toLowerCase(),
    );
    const bnb = bsc.assets.find((a) => a.address.toLowerCase() === pools.nativeAsset.toLowerCase());
    const evidence = {
      chainIds,
      bscAssets: bsc.assets.map((a) => a.ticker),
      bnbFee: bnb ? { feeBPS: bnb.feeBPS, fixedFeeAmount: bnb.fixedFeeAmount } : null,
      maxSwapValueBnb: bsc.maxSwapValueWei ? formatEther(BigInt(bsc.maxSwapValueWei)) : null,
      swapsSupported: bsc.swapsSupported,
      mismatched,
    };
    if (mismatched.length > 0 || !bnb) {
      return {
        status: "fail",
        detail: "Relayer contracts or BNB asset differ from the config.",
        evidence,
      };
    }
    return {
      status: "pass",
      detail: `Relayer serves BNB Chain with matching contracts; BNB relay fee ${bnb.feeBPS ?? "?"} bps.`,
      evidence,
    };
  },
};

export const infraEntrypoint: LiveCheck = {
  id: "infra.entrypoint",
  question: "What does the BNB Chain Entrypoint say about native BNB (enabled, minimum, fees)?",
  async run(ctx) {
    const missing = await missingCode(mainnet.bsc, bscRpc(ctx), pools.contracts);
    const config = await bscClient(ctx).readContract({
      address: pools.contracts.entrypoint,
      abi: ENTRYPOINT_ASSETS_ABI,
      functionName: "assets",
      args: [pools.nativeAsset],
    });
    const evidence = {
      contractsWithoutCode: missing,
      enabled: config.enabled,
      minAmountBnb: formatEther(config.minAmount),
      vettingFeeBPS: config.vettingFeeBPS.toString(),
      maxRelayFeeBnb: formatEther(config.maxRelayFee),
    };
    const limitsMatch =
      config.minAmount === pools.nativeMinDepositWei &&
      config.maxRelayFee === pools.nativeMaxRelayFeeWei;
    if (missing.length > 0 || !config.enabled) {
      return {
        status: "fail",
        detail: "A contract has no code, or native BNB is disabled.",
        evidence,
      };
    }
    return {
      status: limitsMatch ? "pass" : "partial",
      detail: limitsMatch
        ? `All contracts deployed; BNB enabled, deposits pay a ${config.vettingFeeBPS.toString()} bps vetting fee.`
        : "BNB is enabled but its on-chain limits differ from packages/core; update the config.",
      evidence,
    };
  },
};

export const infraAsp: LiveCheck = {
  id: "infra.asp",
  question: "Does the ASP serve BNB Chain roots and label status?",
  async run() {
    const roots = (await getJson(`${pools.aspUrl}/${String(mainnet.bsc.id)}/public/mt-roots`)) as {
      mtRoot?: string;
      onchainMtRoot?: string;
      createdAt?: string;
    };
    const unknownLabel = await getJson(`${pools.aspUrl}/labels/1/status`);
    return {
      status: roots.mtRoot ? "pass" : "fail",
      detail: roots.mtRoot
        ? "ASP returns BNB Chain roots and answers label lookups."
        : "ASP returned no BNB Chain root.",
      evidence: {
        rootCreatedAt: roots.createdAt,
        aspRootMatchesOnchain: roots.mtRoot === roots.onchainMtRoot,
        unknownLabelResponse: unknownLabel,
      },
    };
  },
};

export const infraRpcLogs: LiveCheck = {
  id: "infra.rpc-logs",
  question:
    "How wide an eth_getLogs range does the BSC RPC allow (note discovery needs wide scans)?",
  async run(ctx) {
    const client = bscClient(ctx);
    const head = await client.getBlockNumber();
    const spans = [1_000n, 5_000n, 10_000n, 20_000n, 50_000n, 200_000n];
    const results: Record<string, string> = {};
    let widest = 0n;
    for (const span of spans) {
      try {
        const logs = await client.getLogs({
          address: pools.contracts.poolVault,
          fromBlock: head - span,
          toBlock: head,
        });
        results[span.toString()] = `ok, ${String(logs.length)} logs`;
        widest = span;
      } catch (error) {
        results[span.toString()] = errorMessage(error).split("\n")[0] ?? "error";
        break;
      }
    }
    const rpc = ctx.env.LIVE_BSC_RPC_URL ? "LIVE_BSC_RPC_URL" : DEFAULT_RPC.bsc;
    return {
      status: widest >= 50_000n ? "pass" : widest > 0n ? "partial" : "fail",
      detail:
        widest > 0n
          ? `${rpc} allows eth_getLogs over ${widest.toString()} blocks.`
          : `${rpc} rejects even a 1,000-block eth_getLogs.`,
      evidence: { rpc, head: head.toString(), results },
    };
  },
};

export const testnetPools: LiveCheck = {
  id: "testnet.pools",
  question: "Where can Privacy Pools v2 run on a testnet?",
  async run(ctx) {
    const sep = DEPLOYMENTS[SEPOLIA_CHAIN_ID];
    const details = (await getJson(`${pools.relayerUrl}/v1/details`)) as RelayerDetails;
    const relayerChains = details.chains.map((c) => c.id);
    const evidence: Record<string, unknown> = {
      sdkDeployments: Object.keys(DEPLOYMENTS),
      relayerServesSepolia: relayerChains.includes(SEPOLIA_CHAIN_ID),
      relayerServesBscTestnet: relayerChains.includes(97),
    };
    if (!sep) return { status: "fail", detail: "The SDK lists no testnet deployment.", evidence };
    try {
      evidence.sepoliaContractsWithoutCode = await missingCode(
        sepolia,
        ctx.env.LIVE_SEPOLIA_RPC_URL ?? DEFAULT_RPC.sepolia,
        {
          pool: sep.poolAddress,
          entrypoint: sep.entrypointAddress,
          keystore: sep.keystoreAddress,
          aspRegistry: sep.aspRegistryAddress,
        },
      );
    } catch (error) {
      evidence.sepoliaRpcError = errorMessage(error).split("\n")[0];
    }
    try {
      evidence.sepoliaAspRoots = await getJson(
        `${pools.aspUrl}/${String(SEPOLIA_CHAIN_ID)}/public/mt-roots`,
      );
    } catch (error) {
      evidence.sepoliaAspError = errorMessage(error).slice(0, 200);
    }
    const deployed =
      Array.isArray(evidence.sepoliaContractsWithoutCode) &&
      evidence.sepoliaContractsWithoutCode.length === 0;
    const roots = evidence.sepoliaAspRoots as { mtRoot?: string | null } | undefined;
    const aspServes = typeof roots?.mtRoot === "string";
    return {
      status: deployed ? "partial" : "fail",
      detail: deployed
        ? `Contracts live on Ethereum Sepolia, not BNB testnet. The ASP ${aspServes ? "publishes" : "publishes no"} ` +
          `Sepolia root and the production relayer ${evidence.relayerServesSepolia ? "serves" : "does not serve"} Sepolia` +
          (aspServes
            ? "."
            : ", so testnet notes can be deposited and ragequit but not withdrawn privately.")
        : "No usable testnet deployment found.",
      evidence,
    };
  },
};

type SnapshotDeposit = { asset: string; depositedValue: string; blockTimestamp: string };
type Snapshot = {
  snapshotBlockNumber: number;
  deposits: SnapshotDeposit[];
  transacts: unknown[];
  ragequits: unknown[];
  leaves: unknown[];
  hasMore: boolean;
};

/**
 * Pool history comes from the ASP's event snapshot, which the SDK also uses for note
 * discovery. Public RPCs can't serve it: publicnode prunes logs after about two days and
 * bnbchain's dataseed rejects wide eth_getLogs ranges.
 */
export const infraPoolActivity: LiveCheck = {
  id: "infra.pool-activity",
  question:
    "How many deposits does each BNB Chain pool asset get, and at what amounts (sizes the anonymity gate)?",
  async run() {
    const snapshot = (await getJson(
      `${pools.aspUrl}/${String(mainnet.bsc.id)}/public/event-snapshot/payload?entrypoint=${pools.contracts.entrypoint}`,
      60_000,
    )) as Snapshot;
    const details = (await getJson(`${pools.relayerUrl}/v1/details`)) as RelayerDetails;
    const tickers = new Map(
      (details.chains.find((c) => c.id === mainnet.bsc.id)?.assets ?? []).map((a) => [
        a.address.toLowerCase(),
        a.ticker,
      ]),
    );
    const now = Date.now();
    const day = 86_400_000;
    const perAsset: Record<
      string,
      {
        allTime: number;
        last30d: number;
        last7d: number;
        perDay30d: string;
        topAmounts30d: Record<string, number>;
      }
    > = {};
    const amounts30d = new Map<string, Map<string, number>>();
    for (const deposit of snapshot.deposits) {
      const ticker = tickers.get(deposit.asset.toLowerCase()) ?? deposit.asset;
      const age = now - Date.parse(deposit.blockTimestamp);
      const entry = (perAsset[ticker] ??= {
        allTime: 0,
        last30d: 0,
        last7d: 0,
        perDay30d: "0",
        topAmounts30d: {},
      });
      entry.allTime += 1;
      if (age <= 30 * day) {
        entry.last30d += 1;
        const amounts = amounts30d.get(ticker) ?? new Map<string, number>();
        const amount = formatEther(BigInt(deposit.depositedValue));
        amounts.set(amount, (amounts.get(amount) ?? 0) + 1);
        amounts30d.set(ticker, amounts);
      }
      if (age <= 7 * day) entry.last7d += 1;
    }
    for (const [ticker, entry] of Object.entries(perAsset)) {
      entry.perDay30d = (entry.last30d / 30).toFixed(2);
      entry.topAmounts30d = Object.fromEntries(
        [...(amounts30d.get(ticker) ?? new Map<string, number>()).entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5),
      );
    }
    const bnb = perAsset.BNB;
    const perDay = bnb ? bnb.last30d / 30 : 0;
    const gate = 20;
    return {
      status: perDay >= gate ? "pass" : perDay > 0 ? "partial" : "fail",
      detail:
        `Native BNB: ${String(bnb?.last30d ?? 0)} deposits in 30 days (${perDay.toFixed(2)} a day), ` +
        `${String(bnb?.allTime ?? 0)} since launch. A K = ${String(gate)} gate would hold a note for about ` +
        `${perDay > 0 ? Math.ceil(gate / perDay).toString() : "∞"} days at this rate, before counting same-amount deposits.`,
      evidence: {
        snapshotBlock: snapshot.snapshotBlockNumber,
        snapshotComplete: !snapshot.hasMore,
        totals: {
          deposits: snapshot.deposits.length,
          transacts: snapshot.transacts.length,
          ragequits: snapshot.ragequits.length,
          leaves: snapshot.leaves.length,
        },
        perAsset,
      },
    };
  },
};
