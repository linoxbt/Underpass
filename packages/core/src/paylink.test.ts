import { describe, expect, it } from "vitest";
import { decodePayLink, encodePayLink, PAY_LINK_MAX_WEI, PayLinkError } from "./paylink";

const to = "0x45871699c502aAcde4B3F83B51023c364cB7B07F" as const;
const min = 20_000_000_000_000_000n;

describe("pay link", () => {
  it("round-trips", () => {
    const link = { network: "mainnet" as const, to, wei: 20_100_000_000_000_000n };
    const f = encodePayLink(link);
    expect(f).toBe(`v=1&net=mainnet&to=${to}&wei=20100000000000000`);
    expect(decodePayLink(`#${f}`, min)).toEqual(link);
  });

  it("checksums a lower-case address", () => {
    const f = `v=1&net=mainnet&to=${to.toLowerCase()}&wei=${String(min)}`;
    expect(decodePayLink(f, min).to).toBe(to);
  });

  it.each([
    ["another version", `v=2&net=mainnet&to=${to}&wei=${String(min)}`, /isn't an Underpass/],
    ["no network", `v=1&to=${to}&wei=${String(min)}`, /no network/],
    ["a short address", `v=1&net=mainnet&to=0x1234&wei=${String(min)}`, /address is damaged/],
    [
      "a broken checksum",
      `v=1&net=mainnet&to=${to.replace("aAcde", "aacde")}&wei=${String(min)}`,
      /address is damaged/,
    ],
    ["a decimal amount", `v=1&net=mainnet&to=${to}&wei=0.05`, /amount is damaged/],
    ["a leading zero", `v=1&net=mainnet&to=${to}&wei=020`, /amount is damaged/],
    ["under the pool minimum", `v=1&net=mainnet&to=${to}&wei=${String(min - 1n)}`, /less than/],
    [
      "over 10 BNB",
      `v=1&net=mainnet&to=${to}&wei=${String(PAY_LINK_MAX_WEI + 1n)}`,
      /more than 10 BNB/,
    ],
  ])("refuses %s", (_name, fragment, message) => {
    expect(() => decodePayLink(fragment, min)).toThrow(PayLinkError);
    expect(() => decodePayLink(fragment, min)).toThrow(message);
  });
});
