import { z } from "zod";
import { NETWORKS } from "./network";

const blankToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

/** https only; plain http is allowed for localhost, for a local node in development. */
const optionalHttpsUrl = z.preprocess(
  blankToUndefined,
  z
    .url({ protocol: /^https?$/ })
    .refine(
      (u) => u.startsWith("https://") || /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(u),
      {
        error: "must be an https URL",
      },
    )
    .optional(),
);
const optionalText = z.preprocess(blankToUndefined, z.string().trim().min(1).optional());

/**
 * Public settings the web app reads at build time. Everything here ships to the browser,
 * so nothing secret belongs in it. The 1Click key is the known exception: see the spec's
 * residual-risk note; Phase 5 decides whether a proxy replaces it.
 */
export const publicEnvSchema = z.object({
  /**
   * Which network this build talks to. One build serves one network. Defaults to testnet so
   * a build that forgets to set it cannot move real funds; production sets `mainnet`.
   */
  NEXT_PUBLIC_NETWORK: z.preprocess(blankToUndefined, z.enum(NETWORKS).default("testnet")),
  /**
   * BSC RPC for one-time addresses and the Privacy Pools SDK. Note history comes from the
   * ASP, so it needs no archive or wide eth_getLogs.
   */
  NEXT_PUBLIC_BSC_RPC_URL: optionalHttpsUrl,
  /**
   * BSC RPC for reads about the user's own wallet. Kept apart from the one above so one RPC
   * provider doesn't see the wallet and its one-time addresses from the same IP.
   */
  NEXT_PUBLIC_BSC_WALLET_RPC_URL: optionalHttpsUrl,
  /** Reown (WalletConnect) project id, needed for WalletConnect in RainbowKit and NoirWallet. */
  NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: optionalText,
  /** NEAR Intents 1Click API key, sent as X-API-Key. */
  NEXT_PUBLIC_ONE_CLICK_API_KEY: optionalText,
  /**
   * Offer the private-shard hold on bridge out (Phase 10). Off by default: spending from a
   * Confidential Intents account has passed 1Click's API checks but has not paid out with real
   * funds yet. Set `true` to show it as an option.
   */
  NEXT_PUBLIC_ENABLE_HOLD: z.preprocess(
    blankToUndefined,
    z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
  ),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

/** Parses public settings and names every bad field in one error. */
export function parsePublicEnv(raw: Record<string, string | undefined>): PublicEnv {
  const result = publicEnvSchema.safeParse(raw);
  if (!result.success) {
    const fields = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid public environment: ${fields}`);
  }
  return result.data;
}
