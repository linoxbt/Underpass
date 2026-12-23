/**
 * A narrow pass-through to the LI.FI API for the Privacy Pools SDK's swap-on-withdraw quotes,
 * so LI.FI sees this server, not the user's IP, next to the recipient address and amount.
 * Only the two GET endpoints the SDK calls for a same-chain swap are forwarded, only on BNB
 * Chain, and nothing is logged or stored.
 */

export const LIFI_UPSTREAM = "https://li.quest/v1";
export const LIFI_PREFIX = "/api/lifi";
const TIMEOUT_MS = 25_000;
const MAX_QUERY = 4096;
/** BNB Chain: the only chain whose pool Underpass uses. */
const CHAIN = "56";

const ALLOWED = new Set(["/quote", "/status"]);

export type LiFiProxyDeps = { upstream?: string; fetch?: typeof fetch };

function deny(status: number, message: string): Response {
  return Response.json({ message }, { status, headers: { "cache-control": "no-store" } });
}

/**
 * True unless the request shows it comes from one of Underpass's own pages: browsers send
 * `Sec-Fetch-Site: same-origin` on every same-origin fetch. A request without it (a bare
 * script, or a page typed into the address bar) is refused, as the 1Click proxy does.
 */
function crossSite(req: Request, url: URL): boolean {
  if (req.headers.get("sec-fetch-site") !== "same-origin") return true;
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== url.host;
  } catch {
    return true;
  }
}

export async function proxyLiFi(req: Request, deps: LiFiProxyDeps = {}): Promise<Response> {
  const url = new URL(req.url);
  if (crossSite(req, url)) return deny(403, "Only Underpass's own pages can use this");
  if (req.method !== "GET") return deny(405, "Method not allowed");
  if (!url.pathname.startsWith(`${LIFI_PREFIX}/`)) return deny(404, "Not found");
  const path = url.pathname.slice(LIFI_PREFIX.length);
  if (!ALLOWED.has(path)) return deny(404, "Not a LI.FI endpoint Underpass uses");
  if (url.search.length > MAX_QUERY) return deny(414, "Too long");
  const q = url.searchParams;
  // A repeated parameter could pass the check below with one value and reach LI.FI with another.
  const keys = [...q.keys()];
  if (new Set(keys).size !== keys.length) return deny(400, "Each parameter once");
  if (path === "/quote" && (q.get("fromChain") !== CHAIN || q.get("toChain") !== CHAIN)) {
    return deny(400, "Only same-chain BNB Chain swaps");
  }

  const headers = new Headers({ accept: "application/json" });
  const integrator = req.headers.get("x-lifi-integrator");
  if (integrator && /^[\w.-]{1,64}$/.test(integrator)) headers.set("x-lifi-integrator", integrator);

  let res: Response;
  try {
    res = await (deps.fetch ?? fetch)(`${deps.upstream ?? LIFI_UPSTREAM}${path}${url.search}`, {
      method: "GET",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    return deny(timedOut ? 504 : 502, timedOut ? "LI.FI timed out" : "LI.FI unreachable");
  }
  const out = new Headers({
    "cache-control": "no-store",
    "content-type": "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  });
  return new Response(await res.arrayBuffer(), { status: res.status, headers: out });
}
