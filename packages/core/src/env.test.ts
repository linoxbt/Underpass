import { describe, expect, it } from "vitest";
import { parsePublicEnv } from "./env";

describe("parsePublicEnv", () => {
  it("defaults to testnet with nothing else set", () => {
    expect(parsePublicEnv({})).toEqual({
      NEXT_PUBLIC_NETWORK: "testnet",
      NEXT_PUBLIC_ENABLE_HOLD: false,
    });
  });

  it("treats blank values as unset", () => {
    expect(
      parsePublicEnv({
        NEXT_PUBLIC_NETWORK: "",
        NEXT_PUBLIC_BSC_RPC_URL: "  ",
        NEXT_PUBLIC_ONE_CLICK_API_KEY: "",
        NEXT_PUBLIC_ENABLE_HOLD: "",
      }),
    ).toEqual({ NEXT_PUBLIC_NETWORK: "testnet", NEXT_PUBLIC_ENABLE_HOLD: false });
  });

  it("turns the hold on only for the exact value true", () => {
    expect(parsePublicEnv({ NEXT_PUBLIC_ENABLE_HOLD: "true" }).NEXT_PUBLIC_ENABLE_HOLD).toBe(true);
    expect(parsePublicEnv({ NEXT_PUBLIC_ENABLE_HOLD: "false" }).NEXT_PUBLIC_ENABLE_HOLD).toBe(
      false,
    );
    expect(() => parsePublicEnv({ NEXT_PUBLIC_ENABLE_HOLD: "yes" })).toThrow(
      /NEXT_PUBLIC_ENABLE_HOLD/,
    );
  });

  it("accepts mainnet", () => {
    expect(parsePublicEnv({ NEXT_PUBLIC_NETWORK: "mainnet" }).NEXT_PUBLIC_NETWORK).toBe("mainnet");
  });

  it("rejects an unknown network and names the field", () => {
    expect(() => parsePublicEnv({ NEXT_PUBLIC_NETWORK: "Mainnet" })).toThrow(/NEXT_PUBLIC_NETWORK/);
  });

  it("keeps valid values", () => {
    const env = parsePublicEnv({
      NEXT_PUBLIC_BSC_RPC_URL: "https://bsc.example/rpc",
      NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: "abc123",
    });
    expect(env.NEXT_PUBLIC_BSC_RPC_URL).toBe("https://bsc.example/rpc");
    expect(env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID).toBe("abc123");
  });

  it("rejects a non-http RPC url and names the field", () => {
    expect(() => parsePublicEnv({ NEXT_PUBLIC_BSC_RPC_URL: "ftp://bsc.example" })).toThrow(
      /NEXT_PUBLIC_BSC_RPC_URL/,
    );
  });
});
