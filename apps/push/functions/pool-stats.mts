import { loadDeposits, NATIVE_ASSET, PPUSDT_ASSET } from "../src/asp";
import type { Config } from "../src/netlify";
import { secured } from "../src/http";
import { allPoolStats } from "../src/pool-stats";
import { relayerFeeBps } from "../src/relayer-fee";

/**
 * Public pool numbers for the landing page, the Bridge card's wait estimate and the Pool page. The ASP snapshot runs to about a megabyte; this sends a
 * few bytes, and Netlify's CDN keeps the answer for 15 minutes so the ASP is read rarely.
 * Public data only: the request carries nothing about the visitor.
 */
export default secured(async (req: Request) => {
  // Each query string is its own CDN cache entry, so one could make every request read the ASP.
  if (new URL(req.url).search) {
    return Response.json(
      { message: "No query parameters" },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }
  try {
    const [deposits, fee] = await Promise.all([
      loadDeposits(AbortSignal.timeout(60_000)),
      relayerFeeBps(),
    ]);
    const stats = allPoolStats(
      deposits,
      { bnb: NATIVE_ASSET, ppUsdt: PPUSDT_ASSET },
      Math.floor(Date.now() / 1000),
    );
    return Response.json(fee === undefined ? stats : { ...stats, relayerFeeBps: fee }, {
      headers: {
        "cache-control": "public, max-age=300",
        "netlify-cdn-cache-control": "public, durable, s-maxage=900, stale-while-revalidate=3600",
      },
    });
  } catch {
    return Response.json(
      { message: "Pool numbers are unavailable right now" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
});

export const config: Config = { path: "/api/pool/stats", method: "GET" };
