/** Which errors only say the network didn't answer, so a step is run again, not failed. */
import { describe, expect, it, vi } from "vitest";

vi.mock("../network", async () => {
  const { getNetworkConfig } = await import("@underpass/core");
  return { network: getNetworkConfig("mainnet") };
});

const { transientNetworkError } = await import("./common");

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
