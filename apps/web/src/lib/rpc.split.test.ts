import { createPublicClient, custom, type Transport } from "viem";
import { bsc } from "viem/chains";
import { describe, expect, it } from "vitest";
import { splitTransport } from "./rpc";

/** A transport that records the methods it was asked for and answers a fixed value. */
function recorder(seen: string[]): Transport {
  return custom({
    request: ({ method }: { method: string }) => {
      seen.push(method);
      if (method === "eth_getLogs") return Promise.resolve([]);
      if (method === "eth_chainId") return Promise.resolve("0x38");
      if (method === "eth_blockNumber") return Promise.resolve("0x10");
      return Promise.resolve(method === "eth_getBalance" ? "0x1" : "0x");
    },
  });
}

describe("the pool account's split transport", () => {
  it("sends event queries to the read RPC and every read naming the wallet to the wallet's", async () => {
    const anonymous: string[] = [];
    const account: string[] = [];
    const client = createPublicClient({
      chain: bsc,
      transport: splitTransport(recorder(anonymous), recorder(account)),
    });
    const pool = "0x0000000000000000000000000000000000000001";
    const wallet = "0x00000000000000000000000000000000000000aa";
    await client.getLogs({ address: pool, fromBlock: 1n, toBlock: 2n });
    await client.getBlockNumber({ cacheTime: 0 });
    await client.call({ account: wallet, to: pool, data: "0x" });
    await client.getBalance({ address: wallet });
    expect(anonymous).toEqual(["eth_getLogs", "eth_blockNumber"]);
    expect(account).toEqual(["eth_call", "eth_getBalance"]);
  });
});
