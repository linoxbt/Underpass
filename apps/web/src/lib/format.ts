import { BNB_DECIMALS, ZEC_DECIMALS, formatAmount } from "@underpass/core";
import { network } from "./network";

export const fmtBnb = (wei: bigint | string | undefined, digits = 5) =>
  wei === undefined ? "—" : `${formatAmount(BigInt(wei), BNB_DECIMALS, digits)} BNB`;

/** ppUSDT pool shares, 18 decimals like USDT on BNB Chain. */
export const fmtPpUsdt = (shares: bigint | string | undefined, digits = 2) =>
  shares === undefined ? "—" : `${formatAmount(BigInt(shares), BNB_DECIMALS, digits)} ppUSDT`;

export const fmtUsdt = (units: bigint | string | undefined, digits = 2) =>
  units === undefined ? "—" : `${formatAmount(BigInt(units), BNB_DECIMALS, digits)} USDT`;

type PaidFacts = { payToken?: "USDT"; amountIn?: string; noteValue?: string; relayerFee?: string };

/** What a bridge out put in: BNB, or USDT for one paid in USDT. */
export const fmtOutIn = (f: PaidFacts) =>
  f.payToken === "USDT" ? fmtUsdt(f.amountIn) : fmtBnb(f.amountIn);

/** A note's value or fee: BNB, or ppUSDT shares (18 decimals) for a USDT bridge out. */
export const fmtNoteUnits = (f: PaidFacts, value: string | undefined) =>
  f.payToken === "USDT" ? fmtPpUsdt(value, 4) : fmtBnb(value);

export const fmtZec = (zats: bigint | string | undefined, digits = 6) =>
  zats === undefined ? "—" : `${formatAmount(BigInt(zats), ZEC_DECIMALS, digits)} ZEC`;

type InTitleFacts = {
  pocket?: boolean;
  group?: readonly unknown[];
  payLink?: boolean;
  amountIn?: string;
  noteValue?: string;
  deliverTo?: string;
  deliverToken?: "USDT";
};

/** A bridge in's title: a Pocket, a group payment, a pay link or a bridge into the pool. */
export function inTitle(f: InTitleFacts): string {
  if (f.pocket) return `Pocket · ${fmtZec(f.amountIn, 6)}`;
  if (f.group) {
    const n = f.group.length;
    return `Pay · ${String(n)}`;
  }
  const to = f.deliverTo ? (f.deliverToken === "USDT" ? "USDT" : "BNB") : fmtBnb(f.noteValue);
  return f.payLink ? `Pay link · ${fmtBnb(f.noteValue)}` : `ZEC → ${to}`;
}

export function short(value: string | undefined, head = 6, tail = 4): string {
  if (!value) return "—";
  return value.length <= head + tail + 1 ? value : `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function ago(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${String(s)}s ago`;
  if (s < 3600) return `${String(Math.round(s / 60))}m ago`;
  if (s < 86_400) return `${String(Math.round(s / 3600))}h ago`;
  return `${String(Math.round(s / 86_400))}d ago`;
}

/** A waiting rule in a few words: "5 deposits + 24 h". */
export function ruleText(r: { minLaterDeposits: number; minAgeSeconds: number }): string {
  const n = r.minLaterDeposits;
  return `${String(n)} ${n === 1 ? "deposit" : "deposits"} + ${String(r.minAgeSeconds / 3600)} h`;
}

export function duration(seconds: number): string {
  if (seconds < 3600) return `${String(Math.max(1, Math.round(seconds / 60)))} min`;
  if (seconds < 86_400 * 2) return `${String(Math.round(seconds / 3600))} h`;
  return `${String(Math.round(seconds / 86_400))} days`;
}

/**
 * A window between two lengths of time, e.g. "1–12 h" or "30 min–4 h", from the constants
 * that set it. `joiner` goes between the two ends: "–" for tables, " to " in sentences.
 */
export function between(minSeconds: number, maxSeconds: number, joiner = "–"): string {
  const a = duration(minSeconds);
  const b = duration(maxSeconds);
  const unit = (x: string) => x.replace(/^[\d.]+ /, "");
  if (unit(a) === unit(b)) return `${a.replace(/ .*$/, "")}${joiner}${b}`;
  return `${a}${joiner}${b}`;
}

const BSC_EXPLORER =
  network.network === "mainnet" ? "https://bscscan.com" : "https://testnet.bscscan.com";
const ZEC_EXPLORER =
  network.network === "mainnet"
    ? "https://mainnet.zcashexplorer.app"
    : "https://testnet.zcashexplorer.app";

export const bscTx = (hash: string) => `${BSC_EXPLORER}/tx/${hash}`;
export const bscAddress = (a: string) => `${BSC_EXPLORER}/address/${a}`;
export const zecTx = (hash: string) => `${ZEC_EXPLORER}/transactions/${hash}`;

/**
 * Normalises what someone types into an amount field. Phones in many locales type "," as the
 * decimal point, so "1,5" means 1.5, not 15. A lone separator is the decimal point. When both
 * "," and "." appear, the last one is the decimal point and the others group thousands.
 * Several of one kind ("1.234.567") are all grouping. Everything but digits is dropped.
 */
export function cleanAmountInput(raw: string): string {
  const s = raw.replace(/[^\d.,]/g, "");
  const last = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  if (last < 0) return s;
  const sep = s.charAt(last);
  const mixed = s.includes(".") && s.includes(",");
  const repeated = s.split(sep).length > 2;
  if (!mixed && repeated) return s.replace(/[.,]/g, "");
  return s.slice(0, last).replace(/[.,]/g, "") + "." + s.slice(last + 1).replace(/[.,]/g, "");
}

/** A public record's time, in UTC like the evidence files, e.g. "Dec 24, 14:13 UTC". */
export function utcTime(at: string | number): string {
  return `${new Date(at).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC",
  })} UTC`;
}
