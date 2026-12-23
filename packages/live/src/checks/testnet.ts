import { OneClickService } from "@defuse-protocol/one-click-sdk-typescript";
import { getNetworkConfig } from "@underpass/core";
import { configureOneClick } from "../lib/oneclick";
import type { LiveCheck } from "../types";

export const testnetOneClick: LiveCheck = {
  id: "testnet.oneclick",
  question: "Does NEAR Intents 1Click support any testnet chain?",
  async run(ctx) {
    const url = getNetworkConfig("mainnet").oneClickUrl;
    if (!url) throw new Error("mainnet config has no 1Click url");
    configureOneClick(url, ctx.env.ONE_CLICK_API_KEY);
    const tokens = await OneClickService.getTokens();
    const chains = [...new Set(tokens.map((t) => t.blockchain))].sort();
    const testnetLike = chains.filter((c) => /test|sepolia|chapel|devnet|goerli|holesky/i.test(c));
    return {
      status: testnetLike.length > 0 ? "partial" : "fail",
      detail:
        testnetLike.length > 0
          ? `1Click lists testnet-like chains: ${testnetLike.join(", ")}.`
          : `1Click lists ${String(chains.length)} chains, none of them testnets. Swaps are mainnet-only.`,
      evidence: { chains, tokenCount: tokens.length },
    };
  },
};
