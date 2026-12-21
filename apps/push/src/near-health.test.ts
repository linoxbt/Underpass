import { ONE_CLICK_ASSETS } from "@underpass/core";
import { describe, expect, it } from "vitest";
import recorded from "../../../packages/core/src/fixtures/oneclick-quote-out.json";
import {
  appendRun,
  MAX_RUNS,
  runHealthChecks,
  summarize,
  type CheckId,
  type CheckResult,
  type HealthRun,
} from "./near-health";

const UP = "https://1click.test";
const RPC = "https://rpc.test";
const SALT_BYTES = [...new TextEncoder().encode(JSON.stringify("252812b3"))];

type Route = (init: RequestInit) => { status: number; body: unknown };

/** A fake network: each URL answers from a route; a quote's echo follows what was asked. */
function world(over: Partial<Record<string, Route>> = {}) {
  const asked: { url: string; body: unknown }[] = [];
  const routes: Record<string, Route> = {
    [`${UP}/v0/tokens`]: () => ({
      status: 200,
      body: [{ assetId: ONE_CLICK_ASSETS.bnb }, { assetId: ONE_CLICK_ASSETS.zec }],
    }),
    // A real recorded quote: its signature verifies, its echo is ORIGIN_CHAIN to a chain.
    [`${UP}/v0/quote`]: () => ({ status: 201, body: recorded }),
    [RPC]: () => ({ status: 200, body: { result: { result: SALT_BYTES } } }),
    [`${UP}/v0/auth/authenticate`]: () => ({
      status: 201,
      body: { accessToken: "tok", expiresIn: 60 },
    }),
    [`${UP}/v0/account/balances`]: () => ({ status: 200, body: { balances: [] } }),
    ...over,
  };
  const f: typeof fetch = (url, init = {}) => {
    const u = typeof url === "string" ? url : url instanceof URL ? url.href : url.url;
    asked.push({
      url: u,
      body: typeof init.body === "string" ? (JSON.parse(init.body) as unknown) : undefined,
    });
    const route = routes[u];
    const r = route ? route(init) : { status: 404, body: { message: "no route" } };
    return Promise.resolve(new Response(JSON.stringify(r.body), { status: r.status }));
  };
  return { asked, deps: { upstream: UP, key: "k", nearRpc: RPC, fetch: f, now: () => 1_000 } };
}

/** Each check's result by id; a missing check fails the test. */
function byId(run: HealthRun): Record<CheckId, CheckResult> {
  const out = {} as Record<CheckId, CheckResult>;
  for (const c of run.checks) out[c.id] = c;
  for (const id of ["tokens", "hold_quote", "release_quote", "salt", "private_account"] as const)
    expect(out[id]).toBeDefined();
  return out;
}

describe("live confidential-intents checks", () => {
  it("passes the checks that need no quote echo, and asks only for dry quotes", async () => {
    const { deps, asked } = world();
    const run = await runHealthChecks(deps);
    const c = byId(run);
    expect(c.tokens.ok).toBe(true);
    expect(c.salt.detail).toBe("salt 252812b3");
    expect(c.private_account.ok).toBe(true);
    const quotes = asked.filter((a) => a.url.endsWith("/v0/quote"));
    expect(quotes).toHaveLength(2);
    const [hold, release] = quotes;
    for (const q of quotes) {
      expect((q.body as { dry: boolean }).dry).toBe(true);
      expect((q.body as { confidentiality: string }).confidentiality).toBe("advanced");
    }
    // The hold quote pays into a private account; the release spends from one.
    expect((hold?.body as { recipientType: string }).recipientType).toBe("CONFIDENTIAL_INTENTS");
    expect((release?.body as { depositType: string }).depositType).toBe("CONFIDENTIAL_INTENTS");
    // The recorded quote was for a direct payout, so the hold check sees the changed type.
    expect(c.hold_quote.ok).toBe(false);
    expect(c.hold_quote.detail).toMatch(/recipient type/);
  });

  it("fails a quote whose signature does not verify", async () => {
    const tampered = structuredClone(recorded);
    tampered.quote.amountOut = "1";
    const { deps } = world({ [`${UP}/v0/quote`]: () => ({ status: 201, body: tampered }) });
    const c = byId(await runHealthChecks(deps));
    expect(c.release_quote.ok).toBe(false);
    expect(c.release_quote.detail).toMatch(/signature/);
  });

  it("fails a quote that came back less confidential than asked", async () => {
    const { deps } = world({
      [`${UP}/v0/quote`]: () => ({
        status: 201,
        body: {
          ...recorded,
          quoteRequest: { ...recorded.quoteRequest, confidentiality: "public" },
        },
      }),
    });
    const c = byId(await runHealthChecks(deps));
    // The level is not covered by the signature, so either check can catch it.
    expect(c.release_quote.ok).toBe(false);
  });

  it("reports a refused sign-in and keeps running the other checks", async () => {
    const { deps } = world({
      [`${UP}/v0/auth/authenticate`]: () => ({ status: 401, body: { message: "bad nonce" } }),
      [`${UP}/v0/tokens`]: () => ({ status: 500, body: {} }),
    });
    const c = byId(await runHealthChecks(deps));
    expect(c.private_account.ok).toBe(false);
    expect(c.private_account.detail).toMatch(/401 bad nonce/);
    expect(c.tokens.ok).toBe(false);
    expect(c.salt.ok).toBe(true);
  });

  it("flags a brand-new account that reports a balance", async () => {
    const { deps } = world({
      [`${UP}/v0/account/balances`]: () => ({
        status: 200,
        body: { balances: [{ tokenId: ONE_CLICK_ASSETS.zec, available: "5" }] },
      }),
    });
    expect(byId(await runHealthChecks(deps)).private_account.ok).toBe(false);
  });
});

describe("history", () => {
  const run = (at: number, ok: boolean): HealthRun => ({
    at,
    checks: [{ id: "salt", ok, ms: 5, detail: ok ? "ok" : "down" }],
  });

  it("keeps the newest runs first, capped", () => {
    let h: HealthRun[] = [];
    for (let i = 0; i < MAX_RUNS + 10; i++) h = appendRun(h, run(i, true));
    expect(h).toHaveLength(MAX_RUNS);
    expect(h[0]?.at).toBe(MAX_RUNS + 9);
  });

  it("summarizes the latest result and the pass rate", () => {
    const s = summarize([run(3, false), run(2, true), run(1, true), run(0, true)]);
    expect(s.lastRun).toBe(3);
    expect(s.checks[0]).toMatchObject({ id: "salt", ok: false, uptime: 0.75, runs: 4 });
    expect(summarize([])).toEqual({ lastRun: null, checks: [] });
  });
});
