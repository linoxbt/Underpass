import { getNetworkConfig } from "@underpass/core";
import { parseEther } from "viem";
import { ASSETS, QuoteRequest, configureOneClick, dryQuote, summarizeQuote } from "../lib/oneclick";
import {
  throwawayEvmAddress,
  throwawayNearImplicitAccount,
  throwawayZcashAddress,
} from "../lib/throwaway";
import type { Probe, ProbeContext, ProbeResult } from "../types";

/**
 * Without a partner key, 1Click answers confidential quotes with 401 "User authentication is
 * required for confidential intent quotes". A wallet-signed user session (POST
 * /v0/auth/authenticate) does not satisfy it: /v0/quote reads a Bearer token as a partner JWT
 * and rejects the session as "Invalid token". So this is a missing key, not a "no".
 */
function needsKey(
  ctx: ProbeContext,
  evidence: Record<string, unknown>,
  outcomes: QuoteOutcomeLike[],
): ProbeResult | null {
  const authBlocked = outcomes.some((o) => !o.ok && o.status === 401);
  if (!authBlocked || ctx.env.ONE_CLICK_API_KEY) return null;
  return {
    status: "needs-you",
    detail:
      "1Click requires authentication for confidential quotes (401). Rerun with ONE_CLICK_API_KEY " +
      "set to a key from partners.near-intents.org; public quotes on the same route work without one.",
    evidence,
  };
}

type QuoteOutcomeLike = { ok: true } | { ok: false; status: number | null };

const mainnet = getNetworkConfig("mainnet");

function setup(ctx: ProbeContext): void {
  if (!mainnet.oneClickUrl) throw new Error("mainnet config has no 1Click url");
  configureOneClick(mainnet.oneClickUrl, ctx.env.ONE_CLICK_API_KEY);
  if (!ctx.env.ONE_CLICK_API_KEY)
    ctx.log("no ONE_CLICK_API_KEY: quotes are unauthenticated (+0.25% fee)");
}

const SAMPLE_BNB = parseEther("0.1").toString();

export const q1ConfidentialQuote: Probe = {
  id: "q1",
  question: "Does a confidential quote work for BNB on BSC to ZEC, and back?",
  async run(ctx) {
    setup(ctx);
    const out = await dryQuote({
      swapType: QuoteRequest.swapType.EXACT_INPUT,
      originAsset: ASSETS.bnb,
      depositType: QuoteRequest.depositType.ORIGIN_CHAIN,
      destinationAsset: ASSETS.zec,
      amount: SAMPLE_BNB,
      refundTo: throwawayEvmAddress(),
      refundType: QuoteRequest.refundType.ORIGIN_CHAIN,
      recipient: throwawayZcashAddress("mainnet"),
      recipientType: QuoteRequest.recipientType.DESTINATION_CHAIN,
      confidentiality: QuoteRequest.confidentiality.ADVANCED,
    });
    // Bridge in asks for exactly one denomination out, so it uses EXACT_OUTPUT.
    const back = await dryQuote({
      swapType: QuoteRequest.swapType.EXACT_OUTPUT,
      originAsset: ASSETS.zec,
      depositType: QuoteRequest.depositType.ORIGIN_CHAIN,
      destinationAsset: ASSETS.bnb,
      amount: SAMPLE_BNB,
      refundTo: throwawayZcashAddress("mainnet"),
      refundType: QuoteRequest.refundType.ORIGIN_CHAIN,
      recipient: throwawayEvmAddress(),
      recipientType: QuoteRequest.recipientType.DESTINATION_CHAIN,
      confidentiality: QuoteRequest.confidentiality.ADVANCED,
    });
    const evidence = {
      bnbToZec: out.ok ? summarizeQuote(out.response) : out,
      zecToBnbExactOutput: back.ok ? summarizeQuote(back.response) : back,
    };
    const blocked = needsKey(ctx, evidence, [out, back]);
    if (blocked) return blocked;
    if (out.ok && back.ok) {
      return {
        status: "pass",
        detail: 'Both directions return a dry quote with confidentiality "advanced".',
        evidence,
      };
    }
    if (out.ok || back.ok) {
      return {
        status: "partial",
        detail: `Only ${out.ok ? "BNB to ZEC" : "ZEC to BNB"} quotes with confidentiality "advanced".`,
        evidence,
      };
    }
    return { status: "fail", detail: 'Neither direction quotes with "advanced".', evidence };
  },
};

export const q3ShieldedPayout: Probe = {
  id: "q3",
  question: "Can 1Click pay ZEC to a shielded address?",
  async run(ctx) {
    setup(ctx);
    const given = ctx.env.PROBE_ZEC_UNIFIED_ADDRESS;
    const base = {
      swapType: QuoteRequest.swapType.EXACT_INPUT,
      originAsset: ASSETS.bnb,
      depositType: QuoteRequest.depositType.ORIGIN_CHAIN,
      destinationAsset: ASSETS.zec,
      amount: SAMPLE_BNB,
      refundTo: throwawayEvmAddress(),
      refundType: QuoteRequest.refundType.ORIGIN_CHAIN,
      recipientType: QuoteRequest.recipientType.DESTINATION_CHAIN,
    };
    const control = await dryQuote({ ...base, recipient: throwawayZcashAddress("mainnet") });
    // Without a real unified address, a well-formed-looking fake still shows how the API
    // treats the u1 prefix: a type error ("transparent only") answers the question; a
    // checksum error does not.
    const recipient = given ?? `u1${"q".repeat(104)}`;
    const shielded = await dryQuote({ ...base, recipient });
    // Underpass quotes with "advanced"; that needs a partner key, so it runs only with one.
    const confidential = ctx.env.ONE_CLICK_API_KEY
      ? await dryQuote({
          ...base,
          recipient,
          confidentiality: QuoteRequest.confidentiality.ADVANCED,
        })
      : null;
    const evidence = {
      transparentControl: control.ok ? "accepted" : control,
      unifiedAddressSource: given ? "PROBE_ZEC_UNIFIED_ADDRESS" : "synthetic (invalid checksum)",
      unified: shielded.ok ? summarizeQuote(shielded.response) : shielded,
      unifiedAdvanced:
        confidential === null
          ? "skipped: needs ONE_CLICK_API_KEY"
          : confidential.ok
            ? summarizeQuote(confidential.response)
            : confidential,
    };
    if (shielded.ok && confidential?.ok) {
      return {
        status: "pass",
        detail:
          'A dry quote to a shielded unified address works with confidentiality "public" and ' +
          '"advanced". A dry quote checks the address; a real payout confirms delivery.',
        evidence,
      };
    }
    if (shielded.ok) {
      return {
        status: "partial",
        detail:
          confidential === null
            ? 'A unified address is accepted with "public"; rerun with ONE_CLICK_API_KEY for "advanced".'
            : `A unified address is accepted with "public" but not "advanced": ${
                confidential.ok ? "unexpected" : confidential.message
              }`,
        evidence,
      };
    }
    if (given) {
      return {
        status: "fail",
        detail: `1Click rejected a real unified address: ${shielded.message}`,
        evidence,
      };
    }
    return {
      status: "needs-you",
      detail:
        `The synthetic u1 address was rejected (${shielded.message}). Rerun with ` +
        "PROBE_ZEC_UNIFIED_ADDRESS set to your NoirWallet shielded address for a real answer; " +
        "a dry quote sends nothing to it.",
      evidence,
    };
  },
};

export const q6ConfidentialHold: Probe = {
  id: "q6",
  question:
    "Can a BSC deposit settle into a Confidential Intents account, and can that balance later pay ZEC to a t-address?",
  async run(ctx) {
    setup(ctx);
    const account = throwawayNearImplicitAccount();
    const legA = await dryQuote({
      swapType: QuoteRequest.swapType.EXACT_INPUT,
      originAsset: ASSETS.bnb,
      depositType: QuoteRequest.depositType.ORIGIN_CHAIN,
      destinationAsset: ASSETS.zec,
      amount: SAMPLE_BNB,
      refundTo: throwawayEvmAddress(),
      refundType: QuoteRequest.refundType.ORIGIN_CHAIN,
      recipient: account,
      recipientType: QuoteRequest.recipientType.CONFIDENTIAL_INTENTS,
      confidentiality: QuoteRequest.confidentiality.ADVANCED,
    });
    const legB = await dryQuote({
      swapType: QuoteRequest.swapType.EXACT_INPUT,
      originAsset: ASSETS.zec,
      depositType: QuoteRequest.depositType.CONFIDENTIAL_INTENTS,
      destinationAsset: ASSETS.zec,
      amount: "1000000", // 0.01 ZEC
      refundTo: account,
      refundType: QuoteRequest.refundType.CONFIDENTIAL_INTENTS,
      recipient: throwawayZcashAddress("mainnet"),
      recipientType: QuoteRequest.recipientType.DESTINATION_CHAIN,
      confidentiality: QuoteRequest.confidentiality.ADVANCED,
    });
    const evidence = {
      legA_bscToConfidentialAccount: legA.ok ? summarizeQuote(legA.response) : legA,
      legB_confidentialAccountToZec: legB.ok ? summarizeQuote(legB.response) : legB,
    };
    const blocked = needsKey(ctx, evidence, [legA, legB]);
    if (blocked) return blocked;
    if (legA.ok && legB.ok) {
      return {
        status: "partial",
        detail:
          "Both legs quote. Spending from the account still needs a signed intent (Signed Intent " +
          "Execution); that is checked with a real account in phase 10.",
        evidence,
      };
    }
    if (legA.ok) {
      return {
        status: "partial",
        detail: `Leg A (BSC into a confidential account) quotes; leg B does not: ${legB.ok ? "" : legB.message}`,
        evidence,
      };
    }
    return {
      status: "fail",
      detail: `A BSC deposit can't be quoted into a confidential account: ${legA.message}`,
      evidence,
    };
  },
};
