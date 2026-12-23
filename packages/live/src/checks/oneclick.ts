import {
  ApiError,
  GenerateSwapTransferIntentRequest,
  IntentStandardEnum,
  OneClickService,
  SubmitSwapTransferIntentRequest,
} from "@defuse-protocol/one-click-sdk-typescript";
import {
  checkPayoutIntent,
  confidentialAccountId,
  encodeErc191Signature,
  getNetworkConfig,
  holdPayoutQuote,
} from "@underpass/core";
import { parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { ASSETS, QuoteRequest, configureOneClick, dryQuote, summarizeQuote } from "../lib/oneclick";
import { throwawayEvmAddress, throwawayZcashAddress } from "../lib/throwaway";
import type { LiveCheck, LiveCheckContext, LiveCheckResult } from "../types";

/**
 * Without a partner key, 1Click answers confidential quotes with 401 "User authentication is
 * required for confidential intent quotes". A wallet-signed user session (POST
 * /v0/auth/authenticate) does not satisfy it: /v0/quote reads a Bearer token as a partner JWT
 * and rejects the session as "Invalid token". So this is a missing key, not a "no".
 */
function needsKey(
  ctx: LiveCheckContext,
  evidence: Record<string, unknown>,
  outcomes: QuoteOutcomeLike[],
): LiveCheckResult | null {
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

function setup(ctx: LiveCheckContext): void {
  if (!mainnet.oneClickUrl) throw new Error("mainnet config has no 1Click url");
  configureOneClick(mainnet.oneClickUrl, ctx.env.ONE_CLICK_API_KEY);
  if (!ctx.env.ONE_CLICK_API_KEY)
    ctx.log("no ONE_CLICK_API_KEY: quotes are unauthenticated (+0.25% fee)");
}

const SAMPLE_BNB = parseEther("0.1").toString();

export const q1ConfidentialQuote: LiveCheck = {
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

export const q3ShieldedPayout: LiveCheck = {
  id: "q3",
  question: "Can 1Click pay ZEC to a shielded address?",
  async run(ctx) {
    setup(ctx);
    const given = ctx.env.LIVE_ZEC_UNIFIED_ADDRESS;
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
      unifiedAddressSource: given ? "LIVE_ZEC_UNIFIED_ADDRESS" : "synthetic (invalid checksum)",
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
        "LIVE_ZEC_UNIFIED_ADDRESS set to your NoirWallet shielded address for a real answer; " +
        "a dry quote sends nothing to it.",
      evidence,
    };
  },
};

export const q6ConfidentialHold: LiveCheck = {
  id: "q6",
  question:
    "Can a BSC deposit settle into a Confidential Intents account, and can the browser's one-time EVM key later spend it to Zcash?",
  async run(ctx) {
    setup(ctx);
    // The app's hold account is the one-time key's own EVM address, so the check uses one too.
    const key = privateKeyToAccount(generatePrivateKey());
    const account = confidentialAccountId(key.address);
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
    const evidence: Record<string, unknown> = {
      account,
      legA_bscToConfidentialAccount: legA.ok ? summarizeQuote(legA.response) : legA,
    };
    const blocked = needsKey(ctx, evidence, [legA]);
    if (blocked) return blocked;
    if (!legA.ok) {
      return {
        status: "fail",
        detail: `A BSC deposit can't be quoted into a confidential account: ${legA.message}`,
        evidence,
      };
    }

    // Leg B for real, from an account that holds nothing: 1Click issues a deposit address and
    // builds the intent, the key signs it and 1Click accepts it. Execution then fails for want
    // of funds, so nothing moves; whether a funded intent pays out needs a real run.
    const amount = 6_000_000n; // 0.06 ZEC
    const legB = await signedPayoutCheck(key, account, amount);
    evidence.legB_signedIntentFromEmptyAccount = legB;
    if (!legB.ok) {
      return {
        status: "partial",
        detail: `Leg A quotes; leg B's signed intent did not go through: ${legB.error}`,
        evidence,
      };
    }
    return {
      status: "partial",
      detail:
        "Leg A quotes into the key's EVM-address account. For leg B, 1Click built an ERC-191 " +
        "intent for intents.far, the browser's check accepted it, and 1Click accepted the " +
        "signature. The account was empty, so execution failed as expected; a funded payout " +
        "is still unproven.",
      evidence,
    };
  },
};

type SignedPayoutCheck =
  | { ok: true; depositAddress: string; intentHash: string; checkedPayload: true }
  | { ok: false; error: string };

async function signedPayoutCheck(
  key: PrivateKeyAccount,
  account: string,
  amount: bigint,
): Promise<SignedPayoutCheck> {
  try {
    const quote = await OneClickService.getQuote({
      ...(holdPayoutQuote({
        dry: false,
        now: Date.now(),
        amountZec: amount,
        account,
        zcashRecipient: throwawayZcashAddress("mainnet"),
      }) as unknown as QuoteRequest),
    });
    const depositAddress = quote.quote.depositAddress;
    if (!depositAddress) return { ok: false, error: "no deposit address issued" };
    const { intent } = await OneClickService.generateIntent({
      type: GenerateSwapTransferIntentRequest.type.SWAP_TRANSFER,
      standard: IntentStandardEnum.ERC191,
      signerId: account,
      depositAddress,
    });
    if (typeof intent.payload !== "string") return { ok: false, error: "payload is not a string" };
    checkPayoutIntent(intent.payload, {
      signerId: account,
      depositAddress,
      maxAmount: amount,
      now: Date.now(),
    });
    const signature = encodeErc191Signature(await key.signMessage({ message: intent.payload }));
    const submitted = await OneClickService.submitIntent({
      type: SubmitSwapTransferIntentRequest.type.SWAP_TRANSFER,
      signedData: {
        standard: "erc191",
        payload: intent.payload,
        signature,
      } as unknown as SubmitSwapTransferIntentRequest["signedData"],
    });
    return { ok: true, depositAddress, intentHash: submitted.intentHash, checkedPayload: true };
  } catch (error) {
    const message =
      error instanceof ApiError
        ? `${String(error.status)} ${JSON.stringify(error.body)}`
        : error instanceof Error
          ? error.message
          : String(error);
    return { ok: false, error: message };
  }
}
