import { afterEach, describe, expect, it, vi } from "vitest";
import { CONFIDENTIAL_ZEC_MINTER } from "@underpass/core";
import { clearConfidentialSessions, readHeldZec } from "./confidential";
import { newOneTimeKey } from "./keys";

vi.mock("./network", async () => {
  const { getNetworkConfig } = await import("@underpass/core");
  return { network: getNetworkConfig("mainnet"), oneClickBase: () => "/api/1click" };
});

const ZEC = "nep141:zec.omft.near";

type Call = { url: string; init: RequestInit };

function stubFetch(balanceStatuses: number[]) {
  const calls: Call[] = [];
  let signIns = 0;
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    if (url.includes("near.org")) {
      const salt = [...new TextEncoder().encode('"252812b3"')];
      return json(200, { result: { result: salt } });
    }
    if (url.endsWith("/v0/auth/authenticate")) {
      signIns++;
      return json(201, { accessToken: `token-${String(signIns)}`, expiresIn: 900 });
    }
    const status = balanceStatuses.shift() ?? 200;
    if (status !== 200) return json(status, { message: "Authorization token required" });
    return json(200, {
      balances: [
        {
          tokenId: `imt:${CONFIDENTIAL_ZEC_MINTER}:${ZEC}`,
          available: "4200000",
          source: "private",
        },
        { tokenId: "nep141:wrap.near", available: "7", source: "private" },
      ],
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("readHeldZec", () => {
  it("signs in with the one-time key and reads the ZEC with the session token", async () => {
    const calls = stubFetch([200]);
    const key = newOneTimeKey();
    const account = key.address.toLowerCase();
    expect(await readHeldZec(key, account)).toBe(4_200_000n);

    const auth = calls.find((c) => c.url.endsWith("/v0/auth/authenticate"));
    const { signedData } = JSON.parse(String(auth?.init.body)) as {
      signedData: { standard: string; payload: string; signature: string };
    };
    expect(signedData.standard).toBe("erc191");
    const payload = JSON.parse(signedData.payload) as { signer_id: string; intents: unknown[] };
    expect(payload.signer_id).toBe(account);
    expect(payload.intents).toEqual([]);

    const bal = calls.find((c) => c.url.endsWith("/v0/account/balances"));
    expect((bal?.init.headers as Record<string, string>).Authorization).toBe("Bearer token-1");
  });

  it("signs in again once when the session is refused", async () => {
    const calls = stubFetch([401, 200]);
    const key = newOneTimeKey();
    expect(await readHeldZec(key, key.address.toLowerCase())).toBe(4_200_000n);
    const tokens = calls
      .filter((c) => c.url.endsWith("/v0/account/balances"))
      .map((c) => (c.init.headers as Record<string, string>).Authorization);
    expect(tokens).toEqual(["Bearer token-1", "Bearer token-2"]);
  });

  it("gives up after a second refusal", async () => {
    stubFetch([401, 401]);
    const key = newOneTimeKey();
    await expect(readHeldZec(key, key.address.toLowerCase())).rejects.toThrow(/HTTP 401/);
  });

  it("keeps the session token until Lock, then signs in again", async () => {
    const calls = stubFetch([200, 200, 200]);
    const key = newOneTimeKey();
    const account = key.address.toLowerCase();
    await readHeldZec(key, account);
    await readHeldZec(key, account);
    const signIns = () => calls.filter((c) => c.url.endsWith("/v0/auth/authenticate")).length;
    expect(signIns()).toBe(1);
    clearConfidentialSessions();
    await readHeldZec(key, account);
    expect(signIns()).toBe(2);
  });

  it("keeps no token from a sign-in that was under way at Lock", async () => {
    const calls = stubFetch([200, 200]);
    const key = newOneTimeKey();
    const account = key.address.toLowerCase();
    const first = readHeldZec(key, account);
    clearConfidentialSessions();
    await first;
    await readHeldZec(key, account);
    expect(calls.filter((c) => c.url.endsWith("/v0/auth/authenticate"))).toHaveLength(2);
  });
});
