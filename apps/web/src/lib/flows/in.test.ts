import { createTransfer, getNetworkConfig, newTransferId, type InTransfer } from "@underpass/core";
import { parseEther } from "viem";
import { describe, expect, it, vi } from "vitest";
import { depositAmount, FUNDING_CHECK_MS, fundingInFlight } from "./in";

vi.mock("../network", () => ({ network: getNetworkConfig("mainnet") }));

const reserve = parseEther("0.0005");

describe("depositAmount", () => {
  it("deposits the quoted amount when the arrival covers it and gas", () => {
    const quoted = parseEther("0.05");
    expect(depositAmount(quoted + reserve, quoted, reserve)).toBe(quoted);
    expect(depositAmount(quoted + 2n * reserve, quoted, reserve)).toBe(quoted);
  });

  it("deposits less when gas rose since the quote", () => {
    const quoted = parseEther("0.05");
    expect(depositAmount(quoted + reserve, quoted, 2n * reserve)).toBe(quoted - reserve);
  });

  it("refuses an amount under the pool minimum", () => {
    expect(depositAmount(parseEther("0.0201"), parseEther("0.02"), reserve)).toBeNull();
    expect(depositAmount(reserve, parseEther("0.02"), reserve)).toBeNull();
  });
});

describe("fundingInFlight", () => {
  const base = createTransfer("in", "mainnet", newTransferId(), 0, {}) as InTransfer;
  it("is false until the wallet is asked to pay", () => {
    expect(fundingInFlight(base, 1_000)).toBe(false);
  });
  it("holds the pay button back for a while after a request, then lets it go", () => {
    const asked = { ...base, facts: { fundingRequestedAt: 1_000 } };
    expect(fundingInFlight(asked, 1_000 + FUNDING_CHECK_MS - 1)).toBe(true);
    expect(fundingInFlight(asked, 1_000 + FUNDING_CHECK_MS)).toBe(false);
  });
});
