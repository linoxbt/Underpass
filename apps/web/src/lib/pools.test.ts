import { DEFAULT_CIRCUIT_MANIFEST } from "@0xbow/privacy-pools-v2-sdk";
import { describe, expect, it } from "vitest";
import { CIRCUIT_MANIFEST } from "./pools";

describe("circuit manifest", () => {
  it("writes every SHA-256 pin as 0x-hex, as the SDK's config schema requires", () => {
    const pins = Object.values(CIRCUIT_MANIFEST).flatMap((e) =>
      Object.entries(e).filter(([k]) => k.endsWith("Sha256")),
    );
    expect(pins.length).toBeGreaterThan(0);
    for (const [, v] of pins) expect(v).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("pins the same circuits and digests the SDK ships", () => {
    for (const [name, entry] of Object.entries(DEFAULT_CIRCUIT_MANIFEST)) {
      const ours = CIRCUIT_MANIFEST[name as keyof typeof CIRCUIT_MANIFEST] as Record<
        string,
        string
      >;
      for (const [k, v] of Object.entries(entry as Record<string, string>)) {
        expect(ours[k]?.replace(/^0x/, "")).toBe(v.replace(/^0x/, ""));
      }
    }
  });
});
