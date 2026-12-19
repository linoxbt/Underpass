import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { deriveProtocolKeys, poolKeysTypedData, protocolKeysFingerprint } from "./keys";

const A = privateKeyToAccount(`0x${"11".repeat(32)}`);
const B = privateKeyToAccount(`0x${"22".repeat(32)}`);

describe("protocolKeysFingerprint", () => {
  it("is the same for the same signature, so a later unlock can be checked", async () => {
    const sig = await A.signTypedData(poolKeysTypedData(A.address, 56));
    const again = await A.signTypedData(poolKeysTypedData(A.address, 56));
    expect(protocolKeysFingerprint(deriveProtocolKeys(A.address, sig))).toBe(
      protocolKeysFingerprint(deriveProtocolKeys(A.address, again)),
    );
  });

  it("differs when the signature gives other keys", async () => {
    const a = await A.signTypedData(poolKeysTypedData(A.address, 56));
    const b = await B.signTypedData(poolKeysTypedData(A.address, 56));
    expect(protocolKeysFingerprint(deriveProtocolKeys(A.address, a))).not.toBe(
      protocolKeysFingerprint(deriveProtocolKeys(A.address, b)),
    );
  });
});
