import { parseEther, type Address, type Chain } from "viem";
import { bsc, bscTestnet } from "viem/chains";

export const NETWORKS = ["mainnet", "testnet"] as const;
export type Network = (typeof NETWORKS)[number];

/** Privacy Pools v2 contracts Underpass calls. */
export type PrivacyPoolsContracts = {
  entrypoint: Address;
  poolVault: Address;
  keystore: Address;
  privacyPoolRelay: Address;
  relaySwaps: Address;
  ppRouter: Address;
  aspRegistry: Address;
  accessRouter: Address;
};

export type PrivacyPoolsDeployment = {
  contracts: PrivacyPoolsContracts;
  /** Placeholder the Entrypoint uses for the chain's native coin. */
  nativeAsset: Address;
  /** Smallest native-coin deposit the pool accepts, in wei. */
  nativeMinDepositWei: bigint;
  /** Largest relayer fee the native pool allows on a withdrawal, in wei. */
  nativeMaxRelayFeeWei: bigint;
  /** Privacy Pools USDT wrapper, if the deployment has one. */
  ppUsdt: Address | null;
  /** Plain USDT on the chain, the token a withdraw-and-swap can pay out in, if any. */
  usdt: Address | null;
  /** Smallest ppUSDT deposit the Entrypoint accepts, in shares (18 decimals). */
  ppUsdtMinDepositShares: bigint;
  /** Largest note the relayer will swap on withdraw, in wei of the native coin. */
  maxSwapValueWei: bigint;
  /** Association Set Provider API. */
  aspUrl: string;
  /** 0xbow relayer API. */
  relayerUrl: string;
  /** Name the relayer uses for this chain in `GET /v1/details`. */
  relayerChainKey: string;
};

export type ZcashNetwork = {
  name: "mainnet" | "testnet";
  /** Prefix of a transparent P2PKH address: t1 on mainnet, tm on testnet. */
  transparentPrefix: "t1" | "tm";
  /** ZEC uses 8 decimals (1 ZEC = 100,000,000 zatoshi) on both networks. */
  decimals: 8;
};

/** A part of Underpass that may not exist on every network. */
export type Service = "privacyPools" | "oneClick" | "noirWalletConnect";

export type NetworkConfig = {
  network: Network;
  bsc: Chain;
  zcash: ZcashNetwork;
  /** `null` where no deployment is confirmed; see `unavailable` for why. */
  privacyPools: PrivacyPoolsDeployment | null;
  /** NEAR Intents 1Click API base url, or `null` where it does not run. */
  oneClickUrl: string | null;
  /** Whether NoirWallet's WalletConnect adapter serves this network. */
  noirWalletConnect: boolean;
  /** Why each missing service is missing, for the UI to show instead of a dead button. */
  unavailable: Partial<Record<Service, string>>;
};

const NATIVE_ASSET: Address = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";

const MAINNET: NetworkConfig = {
  network: "mainnet",
  bsc,
  zcash: { name: "mainnet", transparentPrefix: "t1", decimals: 8 },
  privacyPools: {
    // 0xbow's BNB Chain (chain 56) deployment.
    contracts: {
      entrypoint: "0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3",
      poolVault: "0x0Eb42804BF897662aF851370eaeAdcDBEC1b97ed",
      keystore: "0x6E463391c79b7e1A88eF26E0B023f9A6C9938a71",
      privacyPoolRelay: "0x01a8Fa4dbb60187aD8d3c3d08E7Fb8C14198A461",
      relaySwaps: "0xd0395c08DD8eA7671a7A65bDca8E473e8E8260a8",
      ppRouter: "0x9929Ad2Edc2E0B5D59C3f5b2910812D0c8b84E16",
      aspRegistry: "0x259C0BEa1d783c202509BD3b2688d23b8AEf58B0",
      accessRouter: "0x40a6bC296D87f71Ab31Ca3Bfb50513441fBD5160",
    },
    nativeAsset: NATIVE_ASSET,
    nativeMinDepositWei: parseEther("0.02"),
    nativeMaxRelayFeeWei: parseEther("2"),
    ppUsdt: "0x6C17bE9c864254CA4b2d36223f31AdE94B4d64c2",
    // BSC-USD (Binance-Peg USDT), 18 decimals; the relayer lists it as USDT.
    usdt: "0x55d398326f99059fF775485246999027B3197955",
    // Entrypoint.assets(ppUSDT).minAmount, read Dec 20, 2026. Plain USDT is disabled there.
    ppUsdtMinDepositShares: parseEther("10"),
    // The relayer's own maxSwapValueWei is the live limit; this is the floor used when it is
    // missing from its details.
    maxSwapValueWei: parseEther("0.4"),
    aspUrl: "https://api-v2.0xbow.io",
    relayerUrl: "https://relayer-v2-prod-149184580131.us-east1.run.app",
    relayerChainKey: "bsc",
  },
  oneClickUrl: "https://1click.chaindefuser.com",
  noirWalletConnect: true,
  unavailable: {},
};

/**
 * Testnet fills in a service only once a live check confirms it exists. Until then the
 * service is `null` and the app disables its steps, rather than calling a guessed address.
 * Checked Dec 17, 2026: the relayer serves no testnet; the SDK's only testnet deployment is
 * Ethereum Sepolia, where the ASP publishes no root; 1Click lists no testnet chains.
 */
const TESTNET: NetworkConfig = {
  network: "testnet",
  bsc: bscTestnet,
  zcash: { name: "testnet", transparentPrefix: "tm", decimals: 8 },
  privacyPools: null,
  oneClickUrl: null,
  noirWalletConnect: false,
  unavailable: {
    privacyPools:
      "Privacy Pools v2 has no BNB testnet deployment. Its only testnet, Ethereum Sepolia, has no ASP root or relayer.",
    oneClick: "NEAR Intents 1Click lists no testnet chains, so swaps run on mainnet only.",
    noirWalletConnect: "NoirWallet's WalletConnect adapter is mainnet-only.",
  },
};

const CONFIGS: Record<Network, NetworkConfig> = { mainnet: MAINNET, testnet: TESTNET };

export function getNetworkConfig(network: Network): NetworkConfig {
  return CONFIGS[network];
}

/** Whether a full bridge, pool to shielded ZEC, can run on this network. */
export function canBridge(config: NetworkConfig): boolean {
  return config.privacyPools !== null && config.oneClickUrl !== null;
}
