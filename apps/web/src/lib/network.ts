import { getNetworkConfig } from "@underpass/core";
import { env } from "./env";

/** The network this build serves. Every chain id, address and endpoint comes from here. */
export const network = getNetworkConfig(env.NEXT_PUBLIC_NETWORK);
