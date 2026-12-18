import { parsePublicEnv } from "@underpass/core";

// Next.js inlines NEXT_PUBLIC_* values only where they are written out in full,
// so each one is listed by name rather than passing process.env through.
export const env = parsePublicEnv({
  NEXT_PUBLIC_NETWORK: process.env.NEXT_PUBLIC_NETWORK,
  NEXT_PUBLIC_BSC_RPC_URL: process.env.NEXT_PUBLIC_BSC_RPC_URL,
  NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID,
  NEXT_PUBLIC_ONE_CLICK_API_KEY: process.env.NEXT_PUBLIC_ONE_CLICK_API_KEY,
  NEXT_PUBLIC_ENABLE_HOLD: process.env.NEXT_PUBLIC_ENABLE_HOLD,
  NEXT_PUBLIC_ZCASH_LIGHTWALLETD_URL: process.env.NEXT_PUBLIC_ZCASH_LIGHTWALLETD_URL,
});
