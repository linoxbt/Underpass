import type { Config } from "../src/netlify";
import { secured } from "../src/http";
import { vapidKeys } from "../src/store";

/** The VAPID public key browsers subscribe with. */
export default secured(async () => {
  const { publicKey } = await vapidKeys();
  return Response.json({ publicKey }, { headers: { "cache-control": "public, max-age=3600" } });
});

export const config: Config = { path: "/api/push/key", method: "GET" };
