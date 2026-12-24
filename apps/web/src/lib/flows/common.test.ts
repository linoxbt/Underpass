/** Which errors only say the network didn't answer, so a step is run again, not failed. */
import { describe, expect, it, vi } from "vitest";

vi.mock("../network", async () => {
  const { getNetworkConfig } = await import("@underpass/core");
  return { network: getNetworkConfig("mainnet") };
});

const { checkGasPrice, checkPlainSendGas, signTransfer, transientNetworkError } =
  await import("./common");
const { newOneTimeKey } = await import("../keys");

describe("gas caps", () => {
  it("signs at BNB Chain's usual price and refuses more than 5 gwei", () => {
    expect(checkGasPrice(50_000_000n)).toBe(50_000_000n);
    expect(checkGasPrice(5_000_000_000n)).toBe(5_000_000_000n);
    expect(() => checkGasPrice(5_000_000_001n)).toThrow(/above the 5 gwei/);
    expect(() => checkGasPrice(0n)).toThrow(/gas price/);
  });

  it("refuses a plain send over 100,000 gas", () => {
    expect(checkPlainSendGas(21_000n)).toBe(21_000n);
    expect(() => checkPlainSendGas(100_001n)).toThrow(/100000/);
  });

  it("won't sign a transfer at a price or gas over the caps", async () => {
    const key = newOneTimeKey();
    const to = "0x000000000000000000000000000000000000dEaD";
    await expect(
      signTransfer(key, to, 1n, undefined, { gasPrice: 6_000_000_000n }),
    ).rejects.toThrow(/gwei/);
    await expect(
      signTransfer(key, to, 1n, undefined, { gasPrice: 50_000_000n, gas: 900_000n }),
    ).rejects.toThrow(/plain send/);
  });
});

const named = (name: string, message = "x", cause?: unknown) => {
  const e = new Error(message, cause === undefined ? undefined : { cause });
  e.name = name;
  return e;
};

describe("transientNetworkError", () => {
  it("retries timeouts, dropped connections and rate limits, also when wrapped", () => {
    expect(transientNetworkError(named("HttpRequestError"))).toBe(true);
    expect(transientNetworkError(named("TimeoutError"))).toBe(true);
    expect(transientNetworkError(named("LimitExceededRpcError"))).toBe(true);
    expect(transientNetworkError(new TypeError("fetch failed"))).toBe(true);
    expect(transientNetworkError(new TypeError("Load failed"))).toBe(true);
    // viem wraps the transport error in the call's own error.
    expect(
      transientNetworkError(named("CallExecutionError", "call", named("HttpRequestError"))),
    ).toBe(true);
  });

  it("fails anything that is a real answer", () => {
    expect(transientNetworkError(new Error("execution reverted"))).toBe(false);
    expect(transientNetworkError(named("ContractFunctionRevertedError"))).toBe(false);
    expect(transientNetworkError(new TypeError("x is undefined"))).toBe(false);
    expect(transientNetworkError("fetch failed")).toBe(false);
    expect(transientNetworkError(undefined)).toBe(false);
  });
});
