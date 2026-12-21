import type { Config } from "../src/netlify";
import { saveRun } from "../src/health-store";
import { runHealthChecks } from "../src/near-health";
import { ONE_CLICK_UPSTREAM } from "../src/oneclick-proxy";

/**
 * Every hour: run the live confidential-intents checks (signed `advanced` quotes for the hold
 * and the release, the private-shard salt, a private-account sign-in) and keep the result.
 * Everything is dry or read-only; nothing moves.
 */
export default async () => {
  const run = await runHealthChecks({
    upstream: ONE_CLICK_UPSTREAM,
    key: process.env.ONE_CLICK_API_KEY,
  });
  await saveRun(run);
  console.log(
    "near-health",
    Object.fromEntries(run.checks.map((c) => [c.id, c.ok ? "ok" : `FAIL ${c.detail}`])),
  );
};

// Hourly, at a minute off the hour.
export const config: Config = { schedule: "23 * * * *" };
