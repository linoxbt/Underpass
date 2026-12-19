import { describe, expect, it } from "vitest";
import { isAddress } from "viem";
import { NETWORKS, canBridge, getNetworkConfig } from "./network";

describe("getNetworkConfig", () => {
  it("uses BNB Chain 56 on mainnet and 97 on testnet", () => {
    expect(getNetworkConfig("mainnet").bsc.id).toBe(56);
    expect(getNetworkConfig("testnet").bsc.id).toBe(97);
  });

  it("uses the matching Zcash network", () => {
    expect(getNetworkConfig("mainnet").zcash).toMatchObject({
      name: "mainnet",
      transparentPrefix: "t1",
    });
    expect(getNetworkConfig("testnet").zcash).toMatchObject({
      name: "testnet",
      transparentPrefix: "tm",
    });
  });

  it("runs the full bridge on mainnet only", () => {
    expect(canBridge(getNetworkConfig("mainnet"))).toBe(true);
    expect(canBridge(getNetworkConfig("testnet"))).toBe(false);
  });
});

describe.each(NETWORKS)("%s", (network) => {
  const config = getNetworkConfig(network);

  it("explains every missing service", () => {
    expect(config.privacyPools === null).toBe(config.unavailable.privacyPools !== undefined);
    expect(config.oneClickUrl === null).toBe(config.unavailable.oneClick !== undefined);
    expect(config.noirWalletConnect).toBe(config.unavailable.noirWalletConnect === undefined);
  });

  const pools = config.privacyPools;
  if (pools === null) return;

  const addresses = {
    ...pools.contracts,
    nativeAsset: pools.nativeAsset,
    ...(pools.ppUsdt ? { ppUsdt: pools.ppUsdt } : {}),
    ...(pools.usdt ? { usdt: pools.usdt } : {}),
  };

  it.each(Object.entries(addresses))("%s is a checksummed address", (_name, address) => {
    expect(isAddress(address, { strict: true })).toBe(true);
  });

  it("has no duplicate addresses", () => {
    const lower = Object.values(addresses).map((a) => a.toLowerCase());
    expect(new Set(lower).size).toBe(lower.length);
  });

  it("uses https for every API", () => {
    for (const url of [pools.aspUrl, pools.relayerUrl, config.oneClickUrl]) {
      if (url !== null) expect(url.startsWith("https://")).toBe(true);
    }
  });
});
