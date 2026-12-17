import { BNB_DECIMALS, ZEC_DECIMALS, formatAmount } from "@underpass/core";
import { network } from "./network";

export const fmtBnb = (wei: bigint | string | undefined, digits = 5) =>
  wei === undefined ? "—" : `${formatAmount(BigInt(wei), BNB_DECIMALS, digits)} BNB`;

export const fmtZec = (zats: bigint | string | undefined, digits = 6) =>
  zats === undefined ? "—" : `${formatAmount(BigInt(zats), ZEC_DECIMALS, digits)} ZEC`;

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

export function duration(seconds: number): string {
  if (seconds < 3600) return `${String(Math.max(1, Math.round(seconds / 60)))} min`;
  if (seconds < 86_400 * 2) return `${String(Math.round(seconds / 3600))} h`;
  return `${String(Math.round(seconds / 86_400))} days`;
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
