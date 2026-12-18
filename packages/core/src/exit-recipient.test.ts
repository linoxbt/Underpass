import { describe, expect, it } from "vitest";
import { checkExitRecipient, isDelegatedEoaCode } from "./exit-recipient";

const oneTime = "0x1111111111111111111111111111111111111111";
const owner = "0x2222222222222222222222222222222222222222";
const entrypoint = "0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3";
const fresh = "0x3333333333333333333333333333333333333333";
const known = { oneTimeAddresses: [oneTime], owner, contracts: [entrypoint] };

describe("checkExitRecipient", () => {
  it("accepts a fresh address", () => {
    expect(checkExitRecipient(fresh, known)).toEqual({ ok: true });
  });
  it("refuses a one-time address in any letter case", () => {
    const r = checkExitRecipient(oneTime.toUpperCase().replace("0X", "0x"), known);
    expect(r.ok).toBe(false);
  });
  it("refuses the zero address, a pool contract and non-addresses", () => {
    expect(checkExitRecipient("0x0000000000000000000000000000000000000000", known).ok).toBe(false);
    expect(checkExitRecipient(entrypoint.toLowerCase(), known).ok).toBe(false);
    expect(checkExitRecipient("0x1234", known).ok).toBe(false);
    expect(checkExitRecipient("t1abc", known).ok).toBe(false);
  });
  it("refuses a mixed-case address whose checksum is wrong", () => {
    const typo = "0xCA1E072236D231130059eeA6Bfceb7F4e9a1F0C3".replace("D231", "d231");
    expect(checkExitRecipient(typo, known)).toMatchObject({ ok: false, reason: /checksum/ });
    expect(checkExitRecipient(fresh, known).ok).toBe(true); // all lowercase has no checksum
  });

  it("allows the connected wallet with a warning", () => {
    const r = checkExitRecipient(owner, known);
    expect(r.ok && r.warning).toMatch(/connected wallet/);
  });
});

describe("isDelegatedEoaCode", () => {
  it("recognizes an EIP-7702 delegation and nothing else", () => {
    expect(isDelegatedEoaCode(`0xef0100${"ab".repeat(20)}`)).toBe(true);
    expect(isDelegatedEoaCode("0x6080604052")).toBe(false);
    expect(isDelegatedEoaCode(undefined)).toBe(false);
  });
});
