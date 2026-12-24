import { describe, expect, it, vi } from "vitest";
import { ONE_CLICK_ASSETS } from "@underpass/core";
import { bodyShapeProblem, proxyOneClick } from "./oneclick-proxy";

/** A quote body as the app sends one: BNB on BNB Chain to ZEC. */
const QUOTE = {
  dry: true,
  originAsset: ONE_CLICK_ASSETS.bnb,
  destinationAsset: ONE_CLICK_ASSETS.zec,
};

const base = "https://underpass.example/api/1click";
const SAME = { "sec-fetch-site": "same-origin" };
/** A request as the app's own page sends it. */
const req = (url: string, init: RequestInit = {}) =>
  new Request(url, { ...init, headers: { ...SAME, ...(init.headers as Record<string, string>) } });

function upstream(status = 200, body: unknown = { ok: true }) {
  return vi.fn<typeof fetch>(() =>
    Promise.resolve(
      Response.json(body, { status, headers: { "set-cookie": "x=1", "x-internal": "y" } }),
    ),
  );
}

/** The url and init of the n-th upstream call. */
function call(f: ReturnType<typeof upstream>, n: number): [string, RequestInit] {
  const c = f.mock.calls[n];
  if (!c) throw new Error(`no call ${String(n)}`);
  const url = c[0];
  return [typeof url === "string" ? url : url instanceof URL ? url.href : url.url, c[1] ?? {}];
}

describe("proxyOneClick", () => {
  it("forwards an allowed call with the server key and only the needed headers", async () => {
    const f = upstream();
    const res = await proxyOneClick(
      req(`${base}/v0/quote`, {
        method: "POST",
        body: JSON.stringify(QUOTE),
        headers: {
          cookie: "c=1",
          "x-api-key": "client-key",
          origin: "https://underpass.example",
          "sec-fetch-site": "same-origin",
        },
      }),
      { key: "server-key", upstream: "https://up", fetch: f },
    );
    expect(res.status).toBe(200);
    const [url, init] = call(f, 0);
    expect(url).toBe("https://up/v0/quote");
    const h = new Headers(init.headers);
    expect(h.get("x-api-key")).toBe("server-key");
    expect(h.get("cookie")).toBeNull();
    expect(h.get("origin")).toBeNull();
    expect(init.body).toBe(JSON.stringify(QUOTE));
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("x-internal")).toBeNull();
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("refuses other sites' pages, app fees and non-JSON bodies", async () => {
    const f = upstream();
    const deps = { key: "k", fetch: f };
    const quote = (body: string, headers: Record<string, string> = SAME) =>
      proxyOneClick(new Request(`${base}/v0/quote`, { method: "POST", body, headers }), deps);
    expect((await quote("{}", { origin: "https://evil.example" })).status).toBe(403);
    expect((await quote("{}", { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await quote("{}", { "sec-fetch-site": "same-site" })).status).toBe(403);
    expect((await quote('{"appFees":[{"recipient":"x","fee":100}]}')).status).toBe(400);
    expect((await quote("not json")).status).toBe(400);
    // A bare request with no browser headers is refused.
    expect((await quote("{}", {})).status).toBe(403);
    expect((await quote("{}", { "sec-fetch-site": "none" })).status).toBe(403);
    // A quote for anything but BNB, USDT on BNB Chain and ZEC isn't from the app.
    expect((await quote("{}")).status).toBe(400);
    const other = { ...QUOTE, destinationAsset: "nep141:wrap.near" };
    expect((await quote(JSON.stringify(other))).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
    const ok = JSON.stringify(QUOTE);
    expect((await quote(ok)).status).toBe(200);
    expect((await quote(ok, { origin: base.replace(/\/api.*$/, "") })).status).toBe(200);
  });

  it("serves an upstream HTML error page as inert JSON", async () => {
    const html = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response("<script>alert(1)</script>", {
          status: 502,
          headers: { "content-type": "text/html" },
        }),
      ),
    );
    const r = await proxyOneClick(req(`${base}/v0/status?depositAddress=a`), {
      key: "k",
      fetch: html,
    });
    expect(r.status).toBe(502);
    expect(r.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(r.headers.get("content-security-policy")).toContain("sandbox");
  });

  it("refuses endpoints and methods the app doesn't use", async () => {
    const f = upstream();
    const deps = { key: "k", fetch: f };
    expect((await proxyOneClick(req(`${base}/v0/orders`), deps)).status).toBe(404);
    expect((await proxyOneClick(req(`${base}/v0/quote`), deps)).status).toBe(405);
    expect((await proxyOneClick(req(`${base}/../admin`), deps)).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });

  it("keeps only the status query parameters and a well-formed bearer token", async () => {
    const f = upstream();
    await proxyOneClick(req(`${base}/v0/status?depositAddress=0xabc&depositMemo=7&evil=1`), {
      key: undefined,
      fetch: f,
    });
    expect(call(f, 0)[0]).toBe(
      "https://1click.chaindefuser.com/v0/status?depositAddress=0xabc&depositMemo=7",
    );
    expect(new Headers(call(f, 0)[1].headers).get("x-api-key")).toBeNull();

    await proxyOneClick(
      req(`${base}/v0/account/balances`, { headers: { authorization: "Bearer a.b-c_d" } }),
      { key: "k", fetch: f },
    );
    expect(new Headers(call(f, 1)[1].headers).get("authorization")).toBe("Bearer a.b-c_d");
    await proxyOneClick(
      req(`${base}/v0/account/balances`, { headers: { authorization: "Basic eA==" } }),
      { key: "k", fetch: f },
    );
    expect(new Headers(call(f, 2)[1].headers).get("authorization")).toBeNull();
  });

  it("caps bodies and reports upstream failures plainly", async () => {
    const big = req(`${base}/v0/quote`, { method: "POST", body: "x".repeat(70_000) });
    expect((await proxyOneClick(big, { key: "k", fetch: upstream() })).status).toBe(413);

    const down = vi.fn<typeof fetch>(() => Promise.reject(new TypeError("fetch failed")));
    const r = await proxyOneClick(req(`${base}/v0/status?depositAddress=a`), {
      key: "k",
      fetch: down,
    });
    expect(r.status).toBe(502);

    const passthrough = await proxyOneClick(
      req(`${base}/v0/quote`, { method: "POST", body: JSON.stringify(QUOTE) }),
      { key: "k", fetch: upstream(401, { message: "bad key" }) },
    );
    expect(passthrough.status).toBe(401);
    expect(await passthrough.json()).toEqual({ message: "bad key" });
  });

  it("forwards intent and sign-in bodies only in the shape the app sends", async () => {
    const signed = { standard: "erc191", payload: "p", signature: "0xs" };
    const good: [string, unknown][] = [
      [
        "/v0/generate-intent",
        { type: "swap_transfer", standard: "erc191", signerId: "0xabc", depositAddress: "0xd" },
      ],
      ["/v0/submit-intent", { type: "swap_transfer", signedData: signed }],
      ["/v0/auth/authenticate", { signedData: signed }],
      ["/v0/deposit/submit", { txHash: "0x1", depositAddress: "0xd" }],
    ];
    for (const [path, body] of good) {
      expect(bodyShapeProblem(path, body)).toBeNull();
      const f = upstream();
      const r = await proxyOneClick(
        req(`${base}${path}`, { method: "POST", body: JSON.stringify(body) }),
        { key: "k", fetch: f },
      );
      expect(r.status).toBe(200);
    }
    const bad: [string, unknown][] = [
      // Another intent type, another signing standard, or a field the app never sends.
      [
        "/v0/generate-intent",
        { type: "withdraw", standard: "erc191", signerId: "a", depositAddress: "d" },
      ],
      [
        "/v0/generate-intent",
        { type: "swap_transfer", standard: "nep413", signerId: "a", depositAddress: "d" },
      ],
      ["/v0/submit-intent", { type: "swap_transfer", signedData: { ...signed, extra: 1 } }],
      [
        "/v0/auth/authenticate",
        { signedData: { standard: "nep413", payload: "p", signature: "s" } },
      ],
      ["/v0/deposit/submit", { txHash: "0x1" }],
      ["/v0/submit-intent", []],
    ];
    for (const [path, body] of bad) {
      const f = upstream();
      const r = await proxyOneClick(
        req(`${base}${path}`, { method: "POST", body: JSON.stringify(body) }),
        { key: "k", fetch: f },
      );
      expect(r.status).toBe(400);
      expect(f).not.toHaveBeenCalled();
    }
  });

  it("takes a status lookup by POST and asks 1Click with a GET, address out of the URL", async () => {
    const f = upstream(200, { status: "SUCCESS" });
    const r = await proxyOneClick(
      req(`${base}/v0/status`, {
        method: "POST",
        body: JSON.stringify({ depositAddress: "0xdep" }),
      }),
      { key: "k", fetch: f },
    );
    expect(r.status).toBe(200);
    const [url, init] = call(f, 0);
    expect(url).toBe("https://1click.chaindefuser.com/v0/status?depositAddress=0xdep");
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
    const extra = await proxyOneClick(
      req(`${base}/v0/status`, {
        method: "POST",
        body: JSON.stringify({ depositAddress: "a", x: 1 }),
      }),
      { key: "k", fetch: upstream() },
    );
    expect(extra.status).toBe(400);
  });
});
