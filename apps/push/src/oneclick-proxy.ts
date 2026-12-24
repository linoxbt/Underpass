/**
 * A narrow pass-through to the NEAR Intents 1Click API that adds the partner key on the
 * server, so the key never ships in the browser bundle. Only the endpoints Underpass uses
 * are forwarded, bodies are capped, and only the headers 1Click needs go either way. Nothing
 * is logged or stored: a request's quote, addresses and token pass through and are dropped.
 *
 * Requests that don't come from Underpass's own pages are refused, a quote can't add app
 * fees on top of Underpass's key, and every POST must have the shape the app sends. A script
 * can still forge browser headers and send that shape; the rate limit and the partner terms
 * bound what that gets, and an intent still needs the holder's own signature to move funds.
 */

import { ONE_CLICK_ASSETS } from "@underpass/core";

export const ONE_CLICK_UPSTREAM = "https://1click.chaindefuser.com";
export const PROXY_PREFIX = "/api/1click";
const MAX_BODY = 64 * 1024;
const TIMEOUT_MS = 25_000;

/** Method and path of every 1Click call the app makes; anything else is refused. */
const ALLOWED: Record<string, readonly string[]> = {
  "/v0/quote": ["POST"],
  "/v0/deposit/submit": ["POST"],
  // POST takes the deposit address in the body, so it stays out of URLs and their logs; the
  // proxy asks 1Click with a GET. GET stays for pages loaded before that change.
  "/v0/status": ["GET", "POST"],
  "/v0/generate-intent": ["POST"],
  "/v0/submit-intent": ["POST"],
  "/v0/auth/authenticate": ["POST"],
  "/v0/account/balances": ["GET"],
};

/**
 * The only assets Underpass swaps: BNB and USDT on BNB Chain, and ZEC. A quote for anything
 * else isn't from the app, and isn't quoted on Underpass's partner key.
 */
export const QUOTE_ASSETS: ReadonlySet<string> = new Set(Object.values(ONE_CLICK_ASSETS));

/** Status query parameters 1Click reads; others are dropped. */
const ALLOWED_QUERY = new Set(["depositAddress", "depositMemo"]);

export type ProxyDeps = {
  key: string | undefined;
  upstream?: string;
  fetch?: typeof fetch;
};

function deny(status: number, message: string): Response {
  return Response.json({ message }, { status, headers: { "cache-control": "no-store" } });
}

/**
 * True unless the request shows it comes from one of Underpass's own pages: browsers send
 * `Sec-Fetch-Site: same-origin` on every same-origin fetch, and an Origin on every POST.
 * A request with neither (a bare script) is refused too; a script can still forge them, so
 * the rate limit stays the real bound.
 */
function crossSite(req: Request, url: URL): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return true;
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== url.host) return true;
    } catch {
      return true;
    }
  }
  return site !== "same-origin" && !origin;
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

/**
 * Null when a POST body has the shape the app itself sends to that endpoint, else why not.
 * The intent and sign-in calls are the ones that move held ZEC, so a body with any other
 * field, standard or intent type isn't from Underpass and isn't forwarded on its key.
 */
export function bodyShapeProblem(path: string, body: unknown): string | null {
  if (!isObject(body)) return "Expected a JSON object";
  switch (path) {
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

export async function proxyOneClick(req: Request, deps: ProxyDeps): Promise<Response> {
  const url = new URL(req.url);
  if (crossSite(req, url)) return deny(403, "Only Underpass's own pages can use this");
  if (!url.pathname.startsWith(`${PROXY_PREFIX}/`)) return deny(404, "Not found");
  const path = url.pathname.slice(PROXY_PREFIX.length);
  const methods = ALLOWED[path];
  if (!methods) return deny(404, "Not a 1Click endpoint Underpass uses");
  if (!methods.includes(req.method)) return deny(405, "Method not allowed");

  const query = new URLSearchParams();
  for (const [k, v] of url.searchParams) if (ALLOWED_QUERY.has(k)) query.append(k, v);

  const headers = new Headers({ accept: "application/json" });
  const auth = req.headers.get("authorization");
  if (auth && /^Bearer [\w.~+/=-]{1,4096}$/.test(auth)) headers.set("authorization", auth);
  if (deps.key) headers.set("x-api-key", deps.key);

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
    const shapeProblem = bodyShapeProblem(path, parsed);
    if (shapeProblem) return deny(400, shapeProblem);
    if (path === "/v0/quote") {
      const q = (parsed && typeof parsed === "object" ? parsed : {}) as Record<string, unknown>;
      // Underpass charges no app fee; a quote asking for one isn't from the app.
      if ("appFees" in q) return deny(400, "App fees aren't allowed");
      for (const side of ["originAsset", "destinationAsset"] as const) {
        const asset = q[side];
        if (typeof asset !== "string" || !QUOTE_ASSETS.has(asset)) {
          return deny(400, "Underpass quotes only BNB, USDT on BNB Chain and ZEC");
        }
      }
    }
    if (path === "/v0/status") {
      // Asked by POST, forwarded as the GET 1Click serves.
      const q = parsed as Record<string, string>;
      for (const k of ALLOWED_QUERY) if (typeof q[k] === "string") query.set(k, q[k]);
      body = undefined;
    } else {
      headers.set("content-type", "application/json");
    }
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
    "cache-control": "no-store",
    "content-type": "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  });
  return new Response(await res.arrayBuffer(), { status: res.status, headers: out });
}
