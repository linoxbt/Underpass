import { getNetworkConfig } from "@underpass/core";
import { env } from "./env";

/** The network this build serves. Every chain id, address and endpoint comes from here. */
export const network = getNetworkConfig(env.NEXT_PUBLIC_NETWORK);

/**
 * Where the app calls 1Click: this site's own proxy (apps/push), which adds the partner key
 * server-side, so the key never ships in the bundle. Null where 1Click doesn't serve the network.
 */
export function oneClickBase(): string | null {
  if (!network.oneClickUrl) return null;
  return `${typeof window === "undefined" ? "" : window.location.origin}/api/1click`;
}
