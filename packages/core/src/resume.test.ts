import { describe, expect, it } from "vitest";
import {
  WITHDRAW_GRACE_MS,
  isDroppedSendError,
  resumeSignedSend,
  resumeWithdrawing,
} from "./resume";

describe("resumeWithdrawing", () => {
  it("confirms when the pool reports the note spent", () => {
    expect(
      resumeWithdrawing({ noteSpent: true, oneTimeBalance: 0n, expected: 100n, sinceQuoteMs: 0 }),
    ).toBe("confirmed");
  });
  it("confirms when funds reached the one-time address before discovery caught up", () => {
    expect(
      resumeWithdrawing({
        noteSpent: false,
        oneTimeBalance: 100n,
        expected: 100n,
        sinceQuoteMs: 0,
      }),
    ).toBe("confirmed");
  });
  it("does not take dust someone sent to the one-time address as the withdrawal", () => {
    expect(
      resumeWithdrawing({ noteSpent: false, oneTimeBalance: 1n, expected: 100n, sinceQuoteMs: 0 }),
    ).toBe("wait");
    expect(
      resumeWithdrawing({
        noteSpent: false,
        oneTimeBalance: 1n,
        expected: 100n,
        sinceQuoteMs: WITHDRAW_GRACE_MS,
      }),
    ).toBe("failed");
  });
  it("needs the spent note when the quoted amount is unknown", () => {
    expect(
      resumeWithdrawing({ noteSpent: false, oneTimeBalance: 5n, expected: 0n, sinceQuoteMs: 0 }),
    ).toBe("wait");
  });
  it("waits while the relayer may still land it", () => {
    expect(
      resumeWithdrawing({
        noteSpent: false,
        oneTimeBalance: 0n,
        expected: 100n,
        sinceQuoteMs: WITHDRAW_GRACE_MS - 1,
      }),
    ).toBe("wait");
  });
  it("gives up once the grace period is over", () => {
    expect(
      resumeWithdrawing({
        noteSpent: false,
        oneTimeBalance: 0n,
        expected: 100n,
        sinceQuoteMs: WITHDRAW_GRACE_MS,
      }),
    ).toBe("failed");
  });
});

describe("resumeSignedSend", () => {
  const base = { recorded: true, txNonce: 0, pendingNonce: 0, latestNonce: 0 } as const;
  it("sends when nothing was signed yet", () => {
    expect(resumeSignedSend({ ...base, recorded: false, receipt: "none" })).toBe("send");
  });
  it("tracks a mined transaction", () => {
    expect(resumeSignedSend({ ...base, receipt: "success", pendingNonce: 1, latestNonce: 1 })).toBe(
      "track",
    );
  });
  it("reports a reverted transaction", () => {
    expect(
      resumeSignedSend({ ...base, receipt: "reverted", pendingNonce: 1, latestNonce: 1 }),
    ).toBe("reverted");
  });
  it("rebroadcasts the saved bytes when the nonce is still unused", () => {
    expect(resumeSignedSend({ ...base, receipt: "none" })).toBe("rebroadcast");
    expect(
      resumeSignedSend({ ...base, receipt: "none", txNonce: 1, pendingNonce: 1, latestNonce: 1 }),
    ).toBe("rebroadcast");
  });
  it("waits while the transaction is pending", () => {
    expect(resumeSignedSend({ ...base, receipt: "none", pendingNonce: 1 })).toBe("wait");
    expect(
      resumeSignedSend({ ...base, receipt: "none", txNonce: 1, pendingNonce: 2, latestNonce: 1 }),
    ).toBe("wait");
  });
  it("reports a send whose nonce was mined under another hash", () => {
    expect(resumeSignedSend({ ...base, receipt: "none", pendingNonce: 1, latestNonce: 1 })).toBe(
      "replaced",
    );
  });
});

describe("isDroppedSendError", () => {
  it("matches node rejections that a fresh signature fixes", () => {
    expect(isDroppedSendError("replacement transaction underpriced")).toBe(true);
    expect(isDroppedSendError("transaction underpriced")).toBe(true);
    expect(isDroppedSendError("max fee per gas less than block base fee")).toBe(true);
    expect(isDroppedSendError("insufficient funds for gas * price + value")).toBe(true);
  });
  it("leaves network errors alone", () => {
    expect(isDroppedSendError("fetch failed")).toBe(false);
    expect(isDroppedSendError("nonce too low")).toBe(false);
  });
});
