/** Association Set Provider (0xbow) API for Privacy Pools v2. */
export const ASP_URL = "https://api-v2.0xbow.io" as const;

/** 0xbow relayer for Privacy Pools v2 withdrawals. */
export const RELAYER_URL = "https://relayer-v2-prod-149184580131.us-east1.run.app" as const;

/** NEAR Intents 1Click API. Authenticates with an `X-API-Key` header. */
export const ONE_CLICK_URL = "https://1click.chaindefuser.com" as const;

/**
 * URL for a deposit label's ASP status. The ASP takes the label as a decimal string,
 * not hex, so this converts it.
 */
export function aspLabelStatusUrl(label: bigint, aspUrl: string = ASP_URL): string {
  if (label < 0n) throw new RangeError("ASP label must be non-negative");
  return `${aspUrl.replace(/\/+$/, "")}/labels/${label.toString(10)}/status`;
}
