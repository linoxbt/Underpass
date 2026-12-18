import { describe, expect, it, vi } from "vitest";
import { proxyOneClick } from "./oneclick-proxy";

const base = "https://underpass.example/api/1click";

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
      new Request(`${base}/v0/quote`, {
        method: "POST",
        body: JSON.stringify({ dry: true }),
        headers: { cookie: "c=1", "x-api-key": "client-key", origin: "https://evil" },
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
    expect(init.body).toBe('{"dry":true}');
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("x-internal")).toBeNull();
  });

  it("refuses endpoints and methods the app doesn't use", async () => {
    const f = upstream();
    const deps = { key: "k", fetch: f };
    expect((await proxyOneClick(new Request(`${base}/v0/orders`), deps)).status).toBe(404);
    expect((await proxyOneClick(new Request(`${base}/v0/quote`), deps)).status).toBe(405);
    expect((await proxyOneClick(new Request(`${base}/../admin`), deps)).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });

  it("keeps only the status query parameters and a well-formed bearer token", async () => {
    const f = upstream();
    await proxyOneClick(
      new Request(`${base}/v0/status?depositAddress=0xabc&depositMemo=7&evil=1`),
      { key: undefined, fetch: f },
    );
    expect(call(f, 0)[0]).toBe(
      "https://1click.chaindefuser.com/v0/status?depositAddress=0xabc&depositMemo=7",
    );
    expect(new Headers(call(f, 0)[1].headers).get("x-api-key")).toBeNull();

    await proxyOneClick(
      new Request(`${base}/v0/account/balances`, { headers: { authorization: "Bearer a.b-c_d" } }),
      { key: "k", fetch: f },
    );
    expect(new Headers(call(f, 1)[1].headers).get("authorization")).toBe("Bearer a.b-c_d");
    await proxyOneClick(
      new Request(`${base}/v0/account/balances`, { headers: { authorization: "Basic eA==" } }),
      { key: "k", fetch: f },
    );
    expect(new Headers(call(f, 2)[1].headers).get("authorization")).toBeNull();
  });

  it("caps bodies and reports upstream failures plainly", async () => {
    const big = new Request(`${base}/v0/quote`, { method: "POST", body: "x".repeat(70_000) });
    expect((await proxyOneClick(big, { key: "k", fetch: upstream() })).status).toBe(413);

    const down = vi.fn<typeof fetch>(() => Promise.reject(new TypeError("fetch failed")));
    const r = await proxyOneClick(new Request(`${base}/v0/status?depositAddress=a`), {
      key: "k",
      fetch: down,
    });
    expect(r.status).toBe(502);

    const passthrough = await proxyOneClick(
      new Request(`${base}/v0/quote`, { method: "POST", body: "{}" }),
      { key: "k", fetch: upstream(401, { message: "bad key" }) },
    );
    expect(passthrough.status).toBe(401);
    expect(await passthrough.json()).toEqual({ message: "bad key" });
  });
});
