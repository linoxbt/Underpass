import { manualProbes } from "./probes/manual-list";
import { q1ConfidentialQuote, q3ShieldedPayout, q6ConfidentialHold } from "./probes/oneclick";
import {
  infraAsp,
  infraEntrypoint,
  infraPoolActivity,
  infraRelayer,
  infraRpcLogs,
  q2Sdk,
  testnetPools,
} from "./probes/privacy-pools";
import { testnetOneClick } from "./probes/testnet";
import { zcashLightwalletd } from "./probes/zcash";
import type { Probe } from "./types";

/** Every probe, in report order: the spec's open questions first, then infrastructure. */
export const PROBES: readonly Probe[] = [
  q1ConfidentialQuote,
  q2Sdk,
  q3ShieldedPayout,
  q6ConfidentialHold,
  ...manualProbes,
  infraRelayer,
  infraEntrypoint,
  infraAsp,
  infraRpcLogs,
  infraPoolActivity,
  zcashLightwalletd,
  testnetPools,
  testnetOneClick,
];
