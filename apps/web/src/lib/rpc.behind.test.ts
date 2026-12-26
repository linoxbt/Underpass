import { createPublicClient, custom, InvalidParamsRpcError } from "viem";
import { describe, expect, it } from "vitest";
import { patientLogs } from "./rpc";

/** A provider whose nodes are a block behind for the first `behind` event queries. */
function lagging(behind: number, message: string) {
  let calls = 0;
  const transport = patientLogs(
    custom({
      request: ({ method }: { method: string }) => {
        if (method === "eth_blockNumber") return Promise.resolve("0x10");
        calls++;
        return calls <= behind
          ? Promise.reject(Object.assign(new Error(message), { code: InvalidParamsRpcError.code }))
          : Promise.resolve([]);
      },
    }),
    1,
  );
  return { client: createPublicClient({ transport }), calls: () => calls };
}

const HEAD = "block range extends beyond current head block: requested 141678337, head 141678336";

describe("event queries against a node that is behind", () => {
  it("asks again until the node has the block", async () => {
    const n = lagging(3, HEAD);
    await expect(n.client.getLogs({ fromBlock: 1n, toBlock: 16n })).resolves.toEqual([]);
    expect(n.calls()).toBe(4);
  });

  it("gives up after a while", async () => {
    const n = lagging(1000, HEAD);
    await expect(n.client.getLogs({ fromBlock: 1n, toBlock: 16n })).rejects.toThrow(
      /beyond current head/,
    );
    expect(n.calls()).toBeLessThan(30);
  });

  it("does not repeat a query that is wrong for another reason", async () => {
    const n = lagging(1000, "invalid topics");
    await expect(n.client.getLogs({ fromBlock: 1n, toBlock: 16n })).rejects.toThrow(
      /invalid topics/,
    );
    expect(n.calls()).toBe(1);
  });
});
