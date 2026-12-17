import { describe, expect, it } from "vitest";
import { parsePublicEnv } from "./env";

describe("parsePublicEnv", () => {
  it("accepts an empty environment", () => {
    expect(parsePublicEnv({})).toEqual({});
  });

  it("treats blank values as unset", () => {
    expect(
      parsePublicEnv({ NEXT_PUBLIC_BSC_RPC_URL: "  ", NEXT_PUBLIC_ONE_CLICK_API_KEY: "" }),
    ).toEqual({});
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
