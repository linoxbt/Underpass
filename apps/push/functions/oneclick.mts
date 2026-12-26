import type { Config } from "../src/netlify";
import { siteBudget } from "../src/budget";
import { secured } from "../src/http";
import { proxyOneClick } from "../src/oneclick-proxy";

/**
 * 1Click with the partner key added server-side to live calls. ONE_CLICK_API_KEY is a
 * Netlify environment variable scoped to Functions; no client code reads it, so no build
 * inlines it. Each endpoint has a site-wide daily budget (src/budget.ts).
 */
const key = () => process.env.ONE_CLICK_API_KEY;

export default secured((req: Request) => proxyOneClick(req, { key: key(), spend: siteBudget() }));

export const config: Config = {
  path: "/api/1click/*",
  method: ["GET", "POST"],
  // Paying thirty people at once is about a hundred requests, then a look every few seconds.
  rateLimit: { windowLimit: 400, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
