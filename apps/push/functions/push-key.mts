import type { Config } from "@netlify/functions";
import { vapidKeys } from "../src/store";

/** The VAPID public key browsers subscribe with. */
export default async () => {
  const { publicKey } = await vapidKeys();
  return Response.json({ publicKey }, { headers: { "cache-control": "public, max-age=3600" } });
};

export const config: Config = { path: "/api/push/key", method: "GET" };
