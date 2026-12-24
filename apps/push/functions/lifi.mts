import type { Config } from "../src/netlify";
import { siteBudget } from "../src/budget";
import { secured } from "../src/http";
import { proxyLiFi } from "../src/lifi-proxy";

/** LI.FI swap quotes for withdraw-and-swap, sent from this server instead of the browser. */
export default secured((req: Request) => proxyLiFi(req, { spend: siteBudget() }));

export const config: Config = {
  path: "/api/lifi/*",
  method: ["GET"],
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
