import { formatUnits, parseUnits } from "viem";

export const BNB_DECIMALS = 18;
export const ZEC_DECIMALS = 8;

/** Parses a user-typed decimal ("0.05") into base units; null when it isn't a plain amount. */
export function parseAmount(input: string, decimals: number): bigint | null {
  const s = input.trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s)) return null;
  const [, frac = ""] = s.split(".");
  if (frac.length > decimals) return null;
  return parseUnits(s, decimals);
}

/** Formats base units for display, trimmed to `maxFraction` digits without rounding up. */
export function formatAmount(value: bigint, decimals: number, maxFraction = 6): string {
  const full = formatUnits(value, decimals);
  const [whole = "0", frac = ""] = full.split(".");
  const cut = frac.slice(0, maxFraction).replace(/0+$/, "");
  return cut ? `${whole}.${cut}` : whole;
}

/** ZEC as the decimal string the NoirWallet adapter expects (at most 8 places). */
export function zatsToZecString(zats: bigint): string {
  return formatAmount(zats, ZEC_DECIMALS, ZEC_DECIMALS);
}

/** Applies basis points, rounding down: `bps(1000n, 25) === 2n`. */
export function bps(value: bigint, basisPoints: number): bigint {
  return (value * BigInt(basisPoints)) / 10_000n;
}
