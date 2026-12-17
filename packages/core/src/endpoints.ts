/**
 * URL for a deposit label's ASP status. The ASP takes the label as a decimal string,
 * not hex, so this converts it. `aspUrl` comes from the network config.
 */
export function aspLabelStatusUrl(label: bigint, aspUrl: string): string {
  if (label < 0n) throw new RangeError("ASP label must be non-negative");
  return `${aspUrl.replace(/\/+$/, "")}/labels/${label.toString(10)}/status`;
}
