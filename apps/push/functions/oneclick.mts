import type { Config } from "../src/netlify";
import { proxyOneClick } from "../src/oneclick-proxy";

/**
 * 1Click with the partner key added server-side. ONE_CLICK_API_KEY is a Netlify environment
 * variable scoped to Functions; no client code reads it, so no build inlines it. The old
 * NEXT_PUBLIC_ name is still read here, server-side only, until it is rotated and removed.
 */
const key = () => {
  if (process.env.ONE_CLICK_API_KEY) return process.env.ONE_CLICK_API_KEY;
  if (process.env.NEXT_PUBLIC_ONE_CLICK_API_KEY) {
    console.warn(
      "1click: using NEXT_PUBLIC_ONE_CLICK_API_KEY; set ONE_CLICK_API_KEY and delete it",
    );
  }
  return process.env.NEXT_PUBLIC_ONE_CLICK_API_KEY;
};

export default (req: Request) => proxyOneClick(req, { key: key() });

export const config: Config = {
  path: "/api/1click/*",
  method: ["GET", "POST"],
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
