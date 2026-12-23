import type { LiveCheck } from "../types";

/**
 * Checks that move real funds. They run with the user, by hand, in the week they are
 * scheduled; these entries keep them in the report so none is forgotten.
 */
function manual(id: string, question: string, steps: string): LiveCheck {
  return {
    id,
    question,
    run: () => Promise.resolve({ status: "needs-you", detail: steps }),
  };
}

export const q4DepositFor = manual(
  "q4",
  "Can one wallet pay for a deposit owned by another wallet's pool keys?",
  "Register a keystore for wallet B, then call depositFor from wallet A with 0.02 BNB for B's " +
    "noteAddressHash. Pass if B's session discovers the note. Runs with the pool deposit code.",
);

export const q5AspSolverFunded = manual(
  "q5",
  "Will the ASP approve a deposit from a fresh address funded by a NEAR solver?",
  "Do one small bridge in: 1Click pays a fresh BSC address, which deposits into the pool. Watch " +
    "the label's ASP status until ACTIVE or REJECTED. Needs ZEC and runs in week 1.",
);

export const q7BrowserShielding = manual(
  "q7",
  "Can the browser build and sign a transparent-to-shielded Zcash transaction from a one-time key?",
  "Fund a one-time t-address with 0.01 ZEC and shield it from the browser with WebZjs. Blocked " +
    "first on a CORS-enabled gRPC-web lightwalletd endpoint (see zcash.lightwalletd).",
);
