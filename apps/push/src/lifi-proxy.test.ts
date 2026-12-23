import { describe, expect, it, vi } from "vitest";
import { proxyLiFi } from "./lifi-proxy";

const base = "https://underpass.example/api/lifi";
const same = { "sec-fetch-site": "same-origin", origin: "https://underpass.example" };

function upstream() {
  return vi.fn<typeof fetch>(() =>
    Promise.resolve(Response.json({ ok: true }, { headers: { "set-cookie": "x=1" } })),
  );
}

describe("proxyLiFi", () => {
  it("forwards a BNB Chain quote with the integrator header only", async () => {
    const f = upstream();
    const res = await proxyLiFi(
      new Request(`${base}/quote?fromChain=56&toChain=56&fromAmount=1`, {
        headers: { ...same, "x-lifi-integrator": "privacy-pools-v2", cookie: "c=1" },
      }),
      { upstream: "https://up", fetch: f },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
    const [url, init] = f.mock.calls[0] ?? [];
    expect(url).toBe("https://up/quote?fromChain=56&toChain=56&fromAmount=1");
    const h = new Headers(init?.headers);
    expect(h.get("x-lifi-integrator")).toBe("privacy-pools-v2");
    expect(h.get("cookie")).toBeNull();
  });

  it("forwards status lookups", async () => {
    const f = upstream();
    const res = await proxyLiFi(new Request(`${base}/status?txHash=0x1`, { headers: same }), {
      fetch: f,
    });
    expect(res.status).toBe(200);
  });

  it("refuses other chains, paths, methods and sites", async () => {
    const f = upstream();
    const at = (u: string, init: RequestInit = { headers: same }) =>
      proxyLiFi(new Request(u, init), { fetch: f }).then((r) => r.status);
    expect(await at(`${base}/quote?fromChain=1&toChain=56`)).toBe(400);
    expect(await at(`${base}/quote?fromChain=56&toChain=1`)).toBe(400);
    expect(await at(`${base}/advanced/routes`)).toBe(404);
    expect(await at(`${base}/quote`, { method: "POST", headers: same })).toBe(405);
    expect(
      await at(`${base}/status?txHash=0x1`, {
        headers: { "sec-fetch-site": "cross-site", origin: "https://evil.example" },
      }),
    ).toBe(403);
    // A bare request with no browser headers is refused.
    expect(await at(`${base}/status?txHash=0x1`, {})).toBe(403);
    // A second fromChain could reach LI.FI in place of the one checked.
    expect(await at(`${base}/quote?fromChain=56&toChain=56&fromChain=1`)).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });

  it("answers 502 when LI.FI is unreachable", async () => {
    const f = vi.fn<typeof fetch>(() => Promise.reject(new Error("down")));
    const res = await proxyLiFi(
      new Request(`${base}/quote?fromChain=56&toChain=56`, { headers: same }),
      { fetch: f },
    );
    expect(res.status).toBe(502);
  });
});
