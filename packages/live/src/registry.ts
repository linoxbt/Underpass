import { manualChecks } from "./checks/manual-list";
import { q1ConfidentialQuote, q3ShieldedPayout, q6ConfidentialHold } from "./checks/oneclick";
import {
  infraAsp,
  infraEntrypoint,
  infraPoolActivity,
  infraRelayer,
  infraRpcLogs,
  q2Sdk,
  testnetPools,
} from "./checks/privacy-pools";
import { testnetOneClick } from "./checks/testnet";
import { zcashLightwalletd } from "./checks/zcash";
import type { LiveCheck } from "./types";

/** Every check, in report order: the open questions first, then infrastructure. */
export const LIVE_CHECKS: readonly LiveCheck[] = [
  q1ConfidentialQuote,
  q2Sdk,
  q3ShieldedPayout,
  q6ConfidentialHold,
  ...manualChecks,
  infraRelayer,
  infraEntrypoint,
  infraAsp,
  infraRpcLogs,
  infraPoolActivity,
  zcashLightwalletd,
  testnetPools,
  testnetOneClick,
];
