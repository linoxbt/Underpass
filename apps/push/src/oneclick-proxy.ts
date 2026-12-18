/**
 * A narrow pass-through to the NEAR Intents 1Click API that adds the partner key on the
 * server, so the key never ships in the browser bundle. Only the endpoints Underpass uses
 * are forwarded, bodies are capped, and only the headers 1Click needs go either way. Nothing
 * is logged or stored: a request's quote, addresses and token pass through and are dropped.
 */

export const ONE_CLICK_UPSTREAM = "https://1click.chaindefuser.com";
export const PROXY_PREFIX = "/api/1click";
const MAX_BODY = 64 * 1024;
const TIMEOUT_MS = 25_000;

/** Method and path of every 1Click call the app makes; anything else is refused. */
const ALLOWED: Record<string, readonly string[]> = {
  "/v0/quote": ["POST"],
  "/v0/deposit/submit": ["POST"],
  "/v0/status": ["GET"],
  "/v0/generate-intent": ["POST"],
  "/v0/submit-intent": ["POST"],
  "/v0/auth/authenticate": ["POST"],
  "/v0/account/balances": ["GET"],
};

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

export async function proxyOneClick(req: Request, deps: ProxyDeps): Promise<Response> {
  const url = new URL(req.url);
  if (!url.pathname.startsWith(`${PROXY_PREFIX}/`)) return deny(404, "Not found");
  const path = url.pathname.slice(PROXY_PREFIX.length);
  const methods = ALLOWED[path];
  if (!methods) return deny(404, "Not a 1Click endpoint Underpass uses");
  if (!methods.includes(req.method)) return deny(405, "Method not allowed");

  const query = new URLSearchParams();
  for (const [k, v] of url.searchParams) if (ALLOWED_QUERY.has(k)) query.append(k, v);
  const qs = query.toString();
  const target = `${deps.upstream ?? ONE_CLICK_UPSTREAM}${path}${qs ? `?${qs}` : ""}`;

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
    headers.set("content-type", "application/json");
  }

  let res: Response;
  try {
    res = await (deps.fetch ?? fetch)(target, {
      method: req.method,
      headers,
      ...(body === undefined ? {} : { body }),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    return deny(timedOut ? 504 : 502, timedOut ? "1Click timed out" : "1Click unreachable");
  }
  const out = new Headers({ "cache-control": "no-store" });
  const type = res.headers.get("content-type");
  if (type) out.set("content-type", type);
  return new Response(await res.arrayBuffer(), { status: res.status, headers: out });
}
