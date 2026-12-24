"use client";

import { usePoolNumbersState, type AssetStats } from "@/lib/pool-stats";

const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;

export type Live<T> = { state: "loading" } | { state: "ok"; value: T } | { state: "failed" };

/**
 * The BNB pool's live numbers and the relayer's fee, for the landing page. Both come from this
 * site's /api/pool/stats, so a visitor's browser calls no relayer or ASP. The fee is "failed"
 * until that endpoint sends it.
 */
export function useLandingStats(): { pool: Live<AssetStats>; fee: Live<string> } {
  const s = usePoolNumbersState();
  if (s.state === "loading") return { pool: s, fee: s };
  if (s.state !== "ok") return { pool: { state: "failed" }, fee: { state: "failed" } };
  const bps = s.numbers.relayerFeeBps;
  return {
    pool: { state: "ok", value: s.numbers.bnb },
    fee: bps === undefined ? { state: "failed" } : { state: "ok", value: pct(bps) },
  };
}

/** The relayer's live fee, or `none` while it loads or when it isn't known. */
export function RelayerFee({ none = "—" }: { none?: string }) {
  const { fee } = useLandingStats();
  return <>{fee.state === "ok" ? fee.value : none}</>;
}

/** The FAQ's cost line: the live fee when it is known, otherwise where to find it. */
export function RelayerFeeSentence() {
  const { fee } = useLandingStats();
  return fee.state === "ok" ? (
    <>The relayer&apos;s fee ({fee.value} right now)</>
  ) : (
    <>The relayer&apos;s fee (the app shows it before you start)</>
  );
}
