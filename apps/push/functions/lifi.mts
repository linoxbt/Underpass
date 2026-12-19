import type { Config } from "../src/netlify";
import { proxyLiFi } from "../src/lifi-proxy";

/** LI.FI swap quotes for withdraw-and-swap, sent from this server instead of the browser. */
export default (req: Request) => proxyLiFi(req);

export const config: Config = {
  path: "/api/lifi/*",
  method: ["GET"],
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
