/**
 * A narrow pass-through to the NEAR Intents 1Click API that adds the partner key on the
 * server, so the key never ships in the browser bundle. Only the endpoints Underpass uses
 * are forwarded, bodies are capped, and only the headers 1Click needs go either way. Nothing
 * is logged or stored: a request's quote, addresses and token pass through and are dropped.
 *
 * Requests that don't come from Underpass's own pages are refused, a quote can't add app
 * fees on top of Underpass's key, and every POST must have the shape the app sends. A script
 * can still forge browser headers and send that shape; the per-IP rate limit, a site-wide
 * daily budget per endpoint (see budget.ts) and the partner terms bound what that gets, and
 * an intent still needs the holder's own signature to move funds. Every quote carries the
 * key, dry ones included: 1Click won't quote a confidential swap without it.
 */

import { DEFAULT_CONFIDENTIALITY, DEFAULT_SLIPPAGE_BPS, ONE_CLICK_ASSETS } from "@underpass/core";

import type { BudgetName, Spend } from "./budget";
import { bodyless, secondsToUtcMidnight, SECURITY_HEADERS } from "./http";
import { crossSite } from "./origin";

export const ONE_CLICK_UPSTREAM = "https://1click.chaindefuser.com";
export const PROXY_PREFIX = "/api/1click";
const MAX_BODY = 64 * 1024;
const TIMEOUT_MS = 25_000;

/** Method and path of every 1Click call the app makes, and the budget it counts against. */
const ALLOWED: Record<string, { methods: readonly string[]; budget: BudgetName }> = {
  "/v0/quote": { methods: ["POST"], budget: "1click-quote" },
  "/v0/deposit/submit": { methods: ["POST"], budget: "1click-deposit-submit" },
  // POST takes the deposit address in the body, so it stays out of URLs and their logs; the
  // proxy asks 1Click with a GET.
  "/v0/status": { methods: ["POST"], budget: "1click-status" },
  "/v0/generate-intent": { methods: ["POST"], budget: "1click-generate-intent" },
  "/v0/submit-intent": { methods: ["POST"], budget: "1click-submit-intent" },
  "/v0/auth/authenticate": { methods: ["POST"], budget: "1click-auth" },
  "/v0/account/balances": { methods: ["GET"], budget: "1click-balances" },
};

/**
 * The only assets Underpass swaps: BNB and USDT on BNB Chain, and ZEC. A quote for anything
 * else isn't from the app, and isn't quoted on Underpass's partner key.
 */
export const QUOTE_ASSETS: ReadonlySet<string> = new Set(Object.values(ONE_CLICK_ASSETS));

/** Status query parameters 1Click reads, taken from the POST body. */
const STATUS_QUERY = ["depositAddress", "depositMemo"] as const;

export type ProxyDeps = {
  key: string | undefined;
  upstream?: string;
  fetch?: typeof fetch;
  /** The site-wide daily budget; absent (tests, local runs) means unlimited. */
  spend?: Spend;
};

function deny(status: number, message: string, extra: Record<string, string> = {}): Response {
  return Response.json(
    { message },
    { status, headers: { ...SECURITY_HEADERS, "cache-control": "no-store", ...extra } },
  );
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(o).every((k) => keys.includes(k));
const ERC191 = (v: unknown) =>
  isObject(v) &&
  onlyKeys(v, ["standard", "payload", "signature"]) &&
  v.standard === "erc191" &&
  typeof v.payload === "string" &&
  typeof v.signature === "string";

/** Every field the app's quote builders set (packages/core/src/oneclick.ts), all required. */
const QUOTE_KEYS = [
  "dry",
  "swapType",
  "slippageTolerance",
  "originAsset",
  "depositType",
  "destinationAsset",
  "amount",
  "refundTo",
  "refundType",
  "recipient",
  "recipientType",
  "deadline",
  "confidentiality",
] as const;

/** An address or account id as the app sends one (a unified Zcash address runs to a few hundred characters). */
const ADDRESSISH = /^[\w.:-]{1,512}$/;

/**
 * Null when a quote body is one the app's builders could have made, else why not. The pairs
 * are the builders': an on-chain deposit refunds on its own chain and pays out on a chain or
 * into a private account, or refunds into the very private account it pays; a deposit from a
 * private account refunds into it and pays out on a chain. Slippage is the app's default or tighter (the yield unwrap asks 0.1%).
 */
export function quoteShapeProblem(q: Record<string, unknown>): string | null {
  if (!onlyKeys(q, QUOTE_KEYS) || QUOTE_KEYS.some((k) => !(k in q))) {
    return "Only the fields Underpass's own quotes have";
  }
  if (typeof q.dry !== "boolean") return "dry must be true or false";
  if (q.swapType !== "EXACT_INPUT" && q.swapType !== "EXACT_OUTPUT") return "Unknown swap type";
  const slip = q.slippageTolerance;
  if (
    typeof slip !== "number" ||
    !Number.isInteger(slip) ||
    slip < 1 ||
    slip > DEFAULT_SLIPPAGE_BPS
  )
    return "Slippage outside what Underpass asks";
  const onChain = q.depositType === "ORIGIN_CHAIN" && q.refundType === "ORIGIN_CHAIN";
  const held = q.depositType === "CONFIDENTIAL_INTENTS" && q.refundType === "CONFIDENTIAL_INTENTS";
  const intoAccount =
    q.depositType === "ORIGIN_CHAIN" &&
    q.refundType === "CONFIDENTIAL_INTENTS" &&
    q.recipientType === "CONFIDENTIAL_INTENTS" &&
    q.refundTo === q.recipient;
  if (!onChain && !held && !intoAccount) return "Deposit and refund types Underpass doesn't use";
  const recipientOk = held
    ? q.recipientType === "DESTINATION_CHAIN"
    : q.recipientType === "DESTINATION_CHAIN" || q.recipientType === "CONFIDENTIAL_INTENTS";
  if (!recipientOk) return "A recipient type Underpass doesn't use";
  if (q.confidentiality !== DEFAULT_CONFIDENTIALITY) return "Underpass asks only for advanced";
  if (typeof q.amount !== "string" || !/^[1-9]\d{0,39}$/.test(q.amount)) return "Bad amount";
  for (const k of ["refundTo", "recipient"] as const) {
    const v = q[k];
    if (typeof v !== "string" || !ADDRESSISH.test(v)) return `Bad ${k}`;
  }
  if (typeof q.deadline !== "string" || !Number.isFinite(Date.parse(q.deadline)))
    return "Bad deadline";
  return null;
}

/**
 * Null when a POST body has the shape the app itself sends to that endpoint, else why not.
 * The intent and sign-in calls are the ones that move held ZEC, so a body with any other
 * field, standard or intent type isn't from Underpass and isn't forwarded on its key.
 */
export function bodyShapeProblem(path: string, body: unknown): string | null {
  if (!isObject(body)) return "Expected a JSON object";
  switch (path) {
    case "/v0/quote":
      return quoteShapeProblem(body);
    case "/v0/generate-intent":
      return onlyKeys(body, ["type", "standard", "signerId", "depositAddress"]) &&
        body.type === "swap_transfer" &&
        body.standard === "erc191" &&
        typeof body.signerId === "string" &&
        typeof body.depositAddress === "string"
        ? null
        : "Only an ERC-191 swap_transfer intent for a quote's deposit address";
    case "/v0/submit-intent":
      return onlyKeys(body, ["type", "signedData"]) &&
        body.type === "swap_transfer" &&
        ERC191(body.signedData)
        ? null
        : "Only a signed ERC-191 swap_transfer intent";
    case "/v0/auth/authenticate":
      return onlyKeys(body, ["signedData"]) && ERC191(body.signedData)
        ? null
        : "Only an ERC-191 sign-in";
    case "/v0/status":
      return onlyKeys(body, ["depositAddress", "depositMemo"]) &&
        typeof body.depositAddress === "string" &&
        (body.depositMemo === undefined || typeof body.depositMemo === "string")
        ? null
        : "Only a deposit address and its memo";
    case "/v0/deposit/submit":
      return onlyKeys(body, ["txHash", "depositAddress", "nearSenderAccount", "memo"]) &&
        typeof body.txHash === "string" &&
        typeof body.depositAddress === "string"
        ? null
        : "Only a deposit transaction and its deposit address";
    default:
      return null;
  }
}

/**
 * What the app reads from a swap's status, and nothing else. 1Click hides a confidential
 * swap's status from callers without a key, and its full answer names the recipient and the
 * refund address: passing it on would tell anyone who has a deposit address where the money
 * went. An answer that isn't a status is dropped, not relayed.
 */
export function trimStatus(raw: unknown): Record<string, unknown> | null {
  if (!isObject(raw) || typeof raw.status !== "string") return null;
  const swap = isObject(raw.swapDetails) ? raw.swapDetails : {};
  const quote = isObject(raw.quoteResponse) ? raw.quoteResponse : {};
  const asked = isObject(quote.quoteRequest) ? quote.quoteRequest : {};
  const units = (v: unknown) => (typeof v === "string" ? v : null);
  const payouts = Array.isArray(swap.destinationChainTxHashes) ? swap.destinationChainTxHashes : [];
  return {
    status: raw.status,
    swapDetails: {
      amountOut: units(swap.amountOut),
      refundedAmount: units(swap.refundedAmount),
      destinationChainTxHashes: payouts
        .filter((h): h is { hash: string } => isObject(h) && typeof h.hash === "string")
        .map((h) => ({ hash: h.hash })),
    },
    ...(typeof asked.confidentiality === "string"
      ? { quoteResponse: { quoteRequest: { confidentiality: asked.confidentiality } } }
      : {}),
  };
}

export async function proxyOneClick(req: Request, deps: ProxyDeps): Promise<Response> {
  const url = new URL(req.url);
  if (crossSite(req, url)) return deny(403, "Only Underpass's own pages can use this");
  if (!url.pathname.startsWith(`${PROXY_PREFIX}/`)) return deny(404, "Not found");
  const path = url.pathname.slice(PROXY_PREFIX.length);
  const route = ALLOWED[path];
  if (!route) return deny(404, "Not a 1Click endpoint Underpass uses");
  if (!route.methods.includes(req.method)) return deny(405, "Method not allowed");

  // No call the app makes carries a query string: the status lookup sends its address in the
  // body. Anything in the URL is dropped.
  const query = new URLSearchParams();
  const headers = new Headers({ accept: "application/json" });
  const auth = req.headers.get("authorization");
  if (auth && /^Bearer [\w.~+/=-]{1,4096}$/.test(auth)) headers.set("authorization", auth);

  let body: string | undefined;
  if (req.method === "POST") {
    const declared = Number(req.headers.get("content-length") ?? "0");
    if (declared > MAX_BODY) return deny(413, "Too large");
    body = await req.text();
    if (body.length > MAX_BODY) return deny(413, "Too large");
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return deny(400, "Expected JSON");
    }
    if (path === "/v0/quote" && isObject(parsed)) {
      // Underpass charges no app fee; a quote asking for one isn't from the app.
      if ("appFees" in parsed) return deny(400, "App fees aren't allowed");
      for (const side of ["originAsset", "destinationAsset"] as const) {
        const asset = parsed[side];
        if (typeof asset !== "string" || !QUOTE_ASSETS.has(asset)) {
          return deny(400, "Underpass quotes only BNB, USDT on BNB Chain and ZEC");
        }
      }
    }
    const shapeProblem = bodyShapeProblem(path, parsed);
    if (shapeProblem) return deny(400, shapeProblem);
    // Dry quotes carry the key too: 1Click refuses a confidential quote without one ("User
    // authentication is required for confidential intent quotes", 401, BNB → ZEC on Dec 24).
    if (path === "/v0/status") {
      // Asked by POST, forwarded as the GET 1Click serves.
      const q = parsed as Record<string, unknown>;
      for (const k of STATUS_QUERY) {
        const v = q[k];
        if (typeof v === "string") query.set(k, v);
      }
      body = undefined;
    } else {
      headers.set("content-type", "application/json");
    }
  }
  if (deps.key) headers.set("x-api-key", deps.key);
  if (deps.spend && !(await deps.spend(route.budget))) {
    return deny(429, "Underpass's daily allowance for this call is used up; try again tomorrow", {
      "retry-after": String(secondsToUtcMidnight()),
    });
  }
  const upstreamMethod = path === "/v0/status" ? "GET" : req.method;
  const qs = query.toString();
  const target = `${deps.upstream ?? ONE_CLICK_UPSTREAM}${path}${qs ? `?${qs}` : ""}`;

  let res: Response;
  try {
    res = await (deps.fetch ?? fetch)(target, {
      method: upstreamMethod,
      headers,
      ...(body === undefined ? {} : { body }),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    return deny(timedOut ? 504 : 502, timedOut ? "1Click timed out" : "1Click unreachable");
  }
  // Always served as inert JSON: an HTML error page from upstream must not render on this
  // origin, next to the vault.
  const out = new Headers({
    ...SECURITY_HEADERS,
    "cache-control": "no-store",
    "content-type": "application/json; charset=utf-8",
  });
  if (path === "/v0/status") {
    const raw: unknown = await res.json().catch(() => null);
    if (res.ok) {
      const status = trimStatus(raw);
      return status
        ? new Response(JSON.stringify(status), { status: res.status, headers: out })
        : deny(502, "1Click sent a status Underpass can't read");
    }
    const message = isObject(raw) && typeof raw.message === "string" ? raw.message : "";
    const body = JSON.stringify({ message: message || `1Click: HTTP ${String(res.status)}` });
    return new Response(bodyless(res.status) ? null : body, { status: res.status, headers: out });
  }
  return new Response(bodyless(res.status) ? null : await res.arrayBuffer(), {
    status: res.status,
    headers: out,
  });
}
