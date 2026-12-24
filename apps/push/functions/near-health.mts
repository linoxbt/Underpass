import type { Config } from "../src/netlify";
import { secured } from "../src/http";
import { loadRuns } from "../src/health-store";
import { summarize } from "../src/near-health";

/**
 * The live confidential-intents checks, for the Status page and anyone who wants to verify
 * them: the latest result of each check, its pass rate over two weeks, and the last 48 runs.
 */
export default secured(async () => {
  try {
    const runs = await loadRuns();
    return Response.json(
      { ...summarize(runs), recent: runs.slice(0, 48) },
      {
        headers: {
          "cache-control": "public, max-age=60",
          "netlify-cdn-cache-control": "public, durable, s-maxage=300",
        },
      },
    );
  } catch {
    return Response.json(
      { message: "The live checks are unavailable right now" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
});

export const config: Config = { path: "/api/near/health", method: "GET" };
