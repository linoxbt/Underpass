import { describe, expect, it, vi } from "vitest";
import * as core from "@underpass/core";
import {
  bridgeInHoldQuote,
  bridgeInQuote,
  bridgeOutQuote,
  checkStatus,
  groupPayoutQuote,
  holdPayoutQuote,
  holdReleaseQuote,
  privateDepositQuote,
} from "@underpass/core";
import { bodyShapeProblem, proxyOneClick, quoteShapeProblem } from "./oneclick-proxy";

const NOW = Date.parse("2026-12-24T00:00:00Z");
const BSC = "0x8ba1f109551bD432803012645Ac136ddd64DBA72";
const NEAR = "a".repeat(64);
const ZEC = `u1${"q".repeat(200)}`;

/** A live quote body as the app sends one: BNB on BNB Chain to ZEC. */
const LIVE = bridgeOutQuote({
  dry: false,
  now: NOW,
  amountWei: 10n ** 17n,
  zcashRecipient: ZEC,
  refundTo: BSC,
});
/** The same as a dry estimate. */
const QUOTE = { ...LIVE, dry: true };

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
        body: JSON.stringify(LIVE),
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
    expect(init.body).toBe(JSON.stringify(LIVE));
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
    const r = await proxyOneClick(
      req(`${base}/v0/status`, { method: "POST", body: JSON.stringify({ depositAddress: "a" }) }),
      { key: "k", fetch: html },
    );
    expect(r.status).toBe(502);
    expect(r.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(r.headers.get("content-security-policy")).toContain("sandbox");
    expect(r.headers.get("x-frame-options")).toBe("DENY");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    expect(r.headers.get("strict-transport-security")).toContain("includeSubDomains");
  });

  it("refuses endpoints and methods the app doesn't use", async () => {
    const f = upstream();
    const deps = { key: "k", fetch: f };
    expect((await proxyOneClick(req(`${base}/v0/orders`), deps)).status).toBe(404);
    expect((await proxyOneClick(req(`${base}/v0/quote`), deps)).status).toBe(405);
    expect((await proxyOneClick(req(`${base}/../admin`), deps)).status).toBe(404);
    // Status lookups are POST only: a GET would put the deposit address in the URL.
    expect((await proxyOneClick(req(`${base}/v0/status?depositAddress=a`), deps)).status).toBe(405);
    expect(f).not.toHaveBeenCalled();
  });

  it("drops query strings and keeps only a well-formed bearer token", async () => {
    const f = upstream();
    await proxyOneClick(
      req(`${base}/v0/status?evil=1`, {
        method: "POST",
        body: JSON.stringify({ depositAddress: "0xabc", depositMemo: "7" }),
      }),
      { key: undefined, fetch: f },
    );
    expect(call(f, 0)[0]).toBe(
      "https://1click.chaindefuser.com/v0/status?depositAddress=0xabc&depositMemo=7",
    );
    expect(new Headers(call(f, 0)[1].headers).get("x-api-key")).toBeNull();

    await proxyOneClick(
      req(`${base}/v0/account/balances?x=1`, { headers: { authorization: "Bearer a.b-c_d" } }),
      { key: "k", fetch: f },
    );
    expect(call(f, 1)[0]).toBe("https://1click.chaindefuser.com/v0/account/balances");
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
    const r = await proxyOneClick(
      req(`${base}/v0/status`, { method: "POST", body: JSON.stringify({ depositAddress: "a" }) }),
      { key: "k", fetch: down },
    );
    expect(r.status).toBe(502);

    const passthrough = await proxyOneClick(
      req(`${base}/v0/quote`, { method: "POST", body: JSON.stringify(LIVE) }),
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

  it("passes on only the status fields the app reads, never who a swap paid or refunds to", async () => {
    const raw = {
      status: "SUCCESS",
      correlationId: "c",
      quoteResponse: {
        signature: "s",
        quoteRequest: {
          confidentiality: "advanced",
          recipient: "RECIPIENT",
          refundTo: "REFUND",
          recipientType: "DESTINATION_CHAIN",
        },
        quote: { depositAddress: "0xdep", amountIn: "1" },
      },
      swapDetails: {
        amountIn: "5",
        amountOut: "7",
        refundedAmount: "0",
        nearTxHashes: ["NEAR"],
        originChainTxHashes: [{ hash: "ORIGIN", explorerUrl: "u" }],
        destinationChainTxHashes: [{ hash: "PAYOUT", explorerUrl: "u" }],
      },
    };
    const status = (body: unknown, code = 200) =>
      proxyOneClick(
        req(`${base}/v0/status`, {
          method: "POST",
          body: JSON.stringify({ depositAddress: "0xdep" }),
        }),
        { key: "k", fetch: upstream(code, body) },
      );
    const ok = await status(raw);
    expect(await ok.json()).toEqual({
      status: "SUCCESS",
      swapDetails: {
        amountOut: "7",
        refundedAmount: "0",
        destinationChainTxHashes: [{ hash: "PAYOUT" }],
      },
      quoteResponse: { quoteRequest: { confidentiality: "advanced" } },
    });
    // What the app keeps is the same from the trimmed answer as from 1Click's own.
    expect(checkStatus(await (await status(raw)).json())).toEqual(checkStatus(raw));

    const pending = await status({ status: "PENDING_DEPOSIT" });
    expect(checkStatus(await pending.json()).status).toBe("PENDING_DEPOSIT");
    // An error keeps 1Click's message, which the app words for the user, and nothing else.
    const missing = await status({ message: "not found", recipient: "RECIPIENT" }, 404);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ message: "not found" });
    // An answer that isn't a status is not relayed as one.
    expect((await status({ recipient: "RECIPIENT" })).status).toBe(502);
  });

  it("sends dry and live quotes with the partner key: confidential quotes need it", async () => {
    const f = upstream();
    const deps = { key: "server-key", fetch: f };
    await proxyOneClick(
      req(`${base}/v0/quote`, { method: "POST", body: JSON.stringify(QUOTE) }),
      deps,
    );
    await proxyOneClick(
      req(`${base}/v0/quote`, { method: "POST", body: JSON.stringify(LIVE) }),
      deps,
    );
    expect(new Headers(call(f, 0)[1].headers).get("x-api-key")).toBe("server-key");
    expect(new Headers(call(f, 1)[1].headers).get("x-api-key")).toBe("server-key");
  });

  it("forwards a 204 or 304 from upstream without a body", async () => {
    for (const status of [204, 304]) {
      const f = vi.fn<typeof fetch>(() => Promise.resolve(new Response(null, { status })));
      const r = await proxyOneClick(
        req(`${base}/v0/deposit/submit`, {
          method: "POST",
          body: JSON.stringify({ txHash: "0x1", depositAddress: "0xd" }),
        }),
        { key: "k", fetch: f },
      );
      expect(r.status).toBe(status);
      expect(r.body).toBeNull();
    }
  });

  it("answers 429 once the endpoint's daily budget is spent, before calling 1Click", async () => {
    const f = upstream();
    const spent: string[] = [];
    const r = await proxyOneClick(
      req(`${base}/v0/quote`, { method: "POST", body: JSON.stringify(LIVE) }),
      {
        key: "k",
        fetch: f,
        spend: (name) => {
          spent.push(name);
          return Promise.resolve(false);
        },
      },
    );
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(spent).toEqual(["1click-quote"]);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("quoteShapeProblem", () => {
  it("accepts every quote the app's builders make", () => {
    const common = { now: NOW };
    const bodies = [
      LIVE,
      QUOTE,
      bridgeOutQuote({
        ...common,
        dry: false,
        amountWei: 10n ** 19n,
        zcashRecipient: ZEC,
        refundTo: BSC,
        hold: { nearAccount: NEAR },
        origin: "USDT",
      }),
      bridgeInQuote({
        ...common,
        dry: true,
        bnbOutWei: 10n ** 17n,
        oneTimeBscAddress: BSC,
        zcashRefundTo: "t1VShbf2fnPt9tY3zDAnBVMWQhqcNAdAoUU",
      }),
      bridgeInHoldQuote({
        ...common,
        dry: false,
        amountZec: 10n ** 7n,
        account: NEAR,
        zcashRefundTo: ZEC,
      }),
      privateDepositQuote({ ...common, dry: false, amountZec: 10n ** 7n, account: NEAR }),
      holdReleaseQuote({
        ...common,
        dry: false,
        amountZec: 10n ** 7n,
        account: NEAR,
        oneTimeBscAddress: BSC,
      }),
      holdPayoutQuote({
        ...common,
        dry: false,
        amountZec: 10n ** 7n,
        account: NEAR,
        zcashRecipient: ZEC,
      }),
      groupPayoutQuote({
        ...common,
        dry: true,
        amountOut: 10n ** 18n,
        token: "USDT",
        account: NEAR,
        recipient: BSC,
      }),
    ];
    for (const b of bodies) expect(quoteShapeProblem(b)).toBeNull();
  });

  it("is tested against every quote builder core exports", () => {
    const builders = Object.entries(core)
      .filter(([k, v]) => typeof v === "function" && /Quote$/.test(k) && !/^(check|parse)/.test(k))
      .map(([k]) => k)
      .sort();
    // A new builder goes in the list above too, or the relay may refuse the app's own quote.
    expect(builders).toEqual([
      "bridgeInHoldQuote",
      "bridgeInQuote",
      "bridgeOutQuote",
      "groupPayoutQuote",
      "holdPayoutQuote",
      "holdReleaseQuote",
      "privateDepositQuote",
    ]);
  });

  it("refuses fields, types and settings the app never sends", () => {
    const bad: Record<string, unknown>[] = [
      { ...LIVE, referral: "someone" },
      { ...LIVE, quoteWaitingTimeMs: 0 },
      (() => {
        const b: Record<string, unknown> = { ...LIVE };
        delete b.deadline;
        return b;
      })(),
      { ...LIVE, swapType: "FLEX_INPUT" },
      { ...LIVE, slippageTolerance: 5000 },
      { ...LIVE, slippageTolerance: 0.5 },
      { ...LIVE, depositType: "INTENTS" },
      { ...LIVE, refundType: "INTENTS" },
      { ...LIVE, depositType: "CONFIDENTIAL_INTENTS" },
      { ...LIVE, recipientType: "INTENTS" },
      {
        ...LIVE,
        depositType: "CONFIDENTIAL_INTENTS",
        refundType: "CONFIDENTIAL_INTENTS",
        recipientType: "CONFIDENTIAL_INTENTS",
      },
      // A refund into a private account is only for the account being paid.
      {
        ...privateDepositQuote({ now: NOW, dry: false, amountZec: 10n ** 7n, account: NEAR }),
        refundTo: "b".repeat(64),
      },
      { ...LIVE, refundType: "CONFIDENTIAL_INTENTS" },
      { ...LIVE, refundType: "CONFIDENTIAL_INTENTS", refundTo: LIVE.recipient },
      { ...LIVE, confidentiality: "public" },
      { ...LIVE, dry: "yes" },
      { ...LIVE, amount: "0" },
      { ...LIVE, amount: "1e18" },
      { ...LIVE, recipient: "a b" },
      { ...LIVE, refundTo: "" },
      { ...LIVE, deadline: "soon" },
    ];
    for (const b of bad) expect(quoteShapeProblem(b)).not.toBeNull();
  });
});
