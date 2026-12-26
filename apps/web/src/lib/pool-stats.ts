"use client";

import { useEffect, useState } from "react";
import {
  ANONYMITY_GATE_DEFAULTS,
  estimateGateWait,
  evaluateGate,
  type GateRule,
  type PoolSizes,
  type SizeCounts,
} from "@underpass/core";
import { network } from "./network";

export type AssetStats = {
  total: number;
  month: number;
  rate: number;
  gateWait: number | null;
  /** Values of the deposits the rule counts, in wei: the last 30 days, and all time. */
  recent?: bigint[];
  crowd?: bigint[];
  /** Deposits on each of the last 30 UTC days, oldest first. */
  days?: { day: string; count: number }[];
};

const weiList = (v: unknown): bigint[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  try {
    return v.map((x) => {
      if (typeof x !== "string" || !/^[0-9]{1,40}$/.test(x)) throw new Error("not wei");
      return BigInt(x);
    });
  } catch {
    return undefined;
  }
};

/** Counts per day from the endpoint, dated back from the time it was made. */
function dayList(v: unknown, at: unknown): AssetStats["days"] {
  if (!Array.isArray(v) || v.length === 0 || v.length > 90) return undefined;
  if (typeof at !== "number" || !Number.isFinite(at)) return undefined;
  if (!v.every((n) => Number.isInteger(n) && n >= 0)) return undefined;
  return (v as number[]).map((count, i) => ({
    day: new Date((at - (v.length - 1 - i) * 86_400) * 1000).toISOString().slice(0, 10),
    count,
  }));
}

/**
 * The wait and the crowd at one amount. The rule counts only later deposits holding at least as
 * much as yours, so a larger amount waits for rarer deposits and hides among fewer. Undefined
 * when the endpoint sent no per-size values.
 */
export function atAmount(
  s: AssetStats | null | undefined,
  amount: bigint | null,
  rule: GateRule = ANONYMITY_GATE_DEFAULTS,
): { wait: number | null; crowd: number } | undefined {
  if (!s?.recent || !s.crowd || amount === null || amount <= 0n) return undefined;
  const rate = s.recent.filter((v) => v >= amount).length / 30;
  const now = 0;
  return {
    wait: estimateGateWait(evaluateGate(now, 0, now, rule), rate),
    crowd: s.crowd.filter((v) => v >= amount).length,
  };
}
/** The likely wait at the pool's overall pace, when no amount is known. */
export function waitAtRate(s: AssetStats | null | undefined, rule: GateRule): number | null {
  return s ? estimateGateWait(evaluateGate(0, 0, 0, rule), s.rate) : null;
}
/** The same values counted by size, for the same-size crowd and the amount presets. */
export function sizesOf(s: AssetStats | null | undefined): PoolSizes | null {
  if (!s?.recent || !s.crowd) return null;
  const count = (list: readonly bigint[]): SizeCounts => {
    const by = new Map<bigint, number>();
    for (const v of list) by.set(v, (by.get(v) ?? 0) + 1);
    return [...by].sort(([a], [b]) => (a < b ? -1 : 1)).map(([v, n]) => [v.toString(), n]);
  };
  return { month: count(s.recent), open: count(s.crowd) };
}
export type PoolNumbers = {
  bnb: AssetStats;
  ppUsdt: AssetStats | null;
  /**
   * The relayer's fee for BNB, in basis points, when the endpoint sends it. Read there, not
   * from the relayer, so a landing-page visitor's browser never calls the relayer.
   */
  relayerFeeBps?: number;
};

function isStats(v: unknown): v is AssetStats {
  const s = v as Partial<AssetStats> | null;
  return (
    typeof s?.total === "number" &&
    typeof s.month === "number" &&
    typeof s.rate === "number" &&
    (s.gateWait === null || typeof s.gateWait === "number" || s.gateWait === undefined)
  );
}

/** Reads /api/pool/stats: BNB at the top level, ppUSDT under `ppUsdt`. Null if it is malformed. */
export function parsePoolNumbers(v: unknown): PoolNumbers | null {
  if (!isStats(v)) return null;
  const pp = (v as { ppUsdt?: unknown }).ppUsdt;
  const pick = (s: AssetStats): AssetStats => {
    const recent = weiList((s as { recent?: unknown }).recent);
    const crowd = weiList((s as { crowd?: unknown }).crowd);
    const days = dayList((s as { days?: unknown }).days, (s as { at?: unknown }).at);
    return {
      total: s.total,
      month: s.month,
      rate: s.rate,
      gateWait: s.gateWait ?? null,
      ...(recent && crowd ? { recent, crowd } : {}),
      ...(days ? { days } : {}),
    };
  };
  const fee = (v as { relayerFeeBps?: unknown }).relayerFeeBps;
  return {
    bnb: pick(v),
    ppUsdt: isStats(pp) ? pick(pp) : null,
    ...(typeof fee === "number" && Number.isFinite(fee) && fee >= 0 ? { relayerFeeBps: fee } : {}),
  };
}

let shared: Promise<PoolNumbers | null> | null = null;

/**
 * One fetch per page load: the numbers are cached for 15 minutes on the CDN anyway. A failed
 * or malformed answer resolves to null and is asked again by the next page that wants it.
 */
function loadPoolNumbers(): Promise<PoolNumbers | null> {
  shared ??= fetch("/api/pool/stats", { signal: AbortSignal.timeout(30_000) })
    .then((r) => (r.ok ? r.json() : null))
    .then(parsePoolNumbers)
    .catch(() => null)
    .then((v) => {
      if (!v) shared = null;
      return v;
    });
  return shared;
}

export type PoolNumbersState =
  | { state: "loading" }
  | { state: "ok"; numbers: PoolNumbers }
  | { state: "failed" }
  | { state: "off" };

/** The pool numbers with their state, so a page can say when they couldn't be read. */
export function usePoolNumbersState(): PoolNumbersState {
  const [s, setS] = useState<PoolNumbersState>(() =>
    network.privacyPools ? { state: "loading" } : { state: "off" },
  );
  useEffect(() => {
    if (!network.privacyPools) return;
    let live = true;
    void loadPoolNumbers().then((v) => {
      if (live) setS(v ? { state: "ok", numbers: v } : { state: "failed" });
    });
    return () => {
      live = false;
    };
  }, []);
  return s;
}

/**
 * Live pool numbers from this site's cached /api/pool/stats (built from the ASP's public
 * snapshot), so pages don't download the whole snapshot. Null until they load.
 */
export function usePoolNumbers(): PoolNumbers | null {
  const s = usePoolNumbersState();
  return s.state === "ok" ? s.numbers : null;
}
