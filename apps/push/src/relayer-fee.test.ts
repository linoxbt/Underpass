import { describe, expect, it } from "vitest";
import { relayerFeeBps } from "./relayer-fee";

const BNB = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const answer =
  (body: unknown, status = 200): typeof fetch =>
  () =>
    Promise.resolve(Response.json(body, { status }));
const ask = (get: typeof fetch) => relayerFeeBps(AbortSignal.timeout(1000), get);

describe("relayerFeeBps", () => {
  it("reads BNB's fee on BNB Chain from the relayer's details", async () => {
    const body = {
      chains: [
        { id: 1, assets: [{ address: BNB, feeBPS: "99" }] },
        {
          id: 56,
          assets: [
            { address: "0x55", feeBPS: "7" },
            { address: BNB, feeBPS: "10" },
          ],
        },
      ],
    };
    expect(await ask(answer(body))).toBe(10);
  });

  it("is undefined, never an error, when the relayer fails or leaves the fee out", async () => {
    expect(await ask(answer({}, 500))).toBeUndefined();
    expect(await ask(answer({ chains: [{ id: 56, assets: [{ address: BNB }] }] }))).toBeUndefined();
    expect(await ask(answer({ chains: [] }))).toBeUndefined();
    expect(await ask(() => Promise.reject(new TypeError("down")))).toBeUndefined();
  });
});
