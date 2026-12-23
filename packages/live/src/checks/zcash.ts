import { errorMessage } from "../lib/http";
import type { LiveCheck } from "../types";

const DEFAULT_ENDPOINTS = {
  mainnet: "https://zec.rocks",
  testnet: "https://testnet.zec.rocks",
} as const;

const PATH = "/cash.z.wallet.sdk.rpc.CompactTxStreamer/GetLightdInfo";
const ORIGIN = "https://underpass.example";

/** What a browser on another origin needs: a CORS preflight that allows a gRPC-web POST. */
async function browserReachable(endpoint: string) {
  try {
    const preflight = await fetch(`${endpoint}${PATH}`, {
      method: "OPTIONS",
      headers: {
        Origin: ORIGIN,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type,x-grpc-web",
      },
      signal: AbortSignal.timeout(15_000),
    });
    const allowOrigin = preflight.headers.get("access-control-allow-origin");
    return {
      preflightStatus: preflight.status,
      allowOrigin,
      browserOk: preflight.ok && (allowOrigin === "*" || allowOrigin === ORIGIN),
    };
  } catch (error) {
    return {
      preflightStatus: null,
      allowOrigin: null,
      browserOk: false,
      error: errorMessage(error),
    };
  }
}

export const zcashLightwalletd: LiveCheck = {
  id: "zcash.lightwalletd",
  question:
    "Can a static web page reach a lightwalletd server (needed for in-browser shielding, open question 7)?",
  async run(ctx) {
    const endpoints = {
      mainnet: ctx.env.LIVE_LIGHTWALLETD_MAINNET ?? DEFAULT_ENDPOINTS.mainnet,
      testnet: ctx.env.LIVE_LIGHTWALLETD_TESTNET ?? DEFAULT_ENDPOINTS.testnet,
    };
    const mainnet = await browserReachable(endpoints.mainnet);
    const testnet = await browserReachable(endpoints.testnet);
    const evidence = { endpoints, mainnet, testnet };
    if (mainnet.browserOk && testnet.browserOk) {
      return {
        status: "pass",
        detail: "Both endpoints allow cross-origin gRPC-web calls.",
        evidence,
      };
    }
    return {
      status: "fail",
      detail:
        "The endpoints serve native gRPC but send no CORS headers, so a browser can't call them. " +
        "The Zcash payout needs a CORS-enabled gRPC-web endpoint: a public one, or a small proxy we run.",
      evidence,
    };
  },
};
