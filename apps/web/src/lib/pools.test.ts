import { DEFAULT_CIRCUIT_MANIFEST } from "@0xbow/privacy-pools-v2-sdk";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CIRCUIT_MANIFEST, circuitGatewayUrls } from "./pools";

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

describe("self-hosted circuits", () => {
  const dir = path.resolve(__dirname, "../../public/circuits");
  const used = ["deposit", "ragequit", "transact_1x1"] as const;

  it("serves every file the three flows use, byte for byte as pinned", () => {
    for (const name of used) {
      const entry = CIRCUIT_MANIFEST[name] as Record<string, string>;
      for (const kind of ["wasm", "provingKey", "verificationKey"]) {
        const cid = entry[`${kind}Cid`] ?? entry[kind];
        const file = path.join(dir, String(cid));
        expect(existsSync(file), `${name} ${kind}`).toBe(true);
        const digest = createHash("sha256").update(readFileSync(file)).digest("hex");
        expect(`0x${digest}`, `${name} ${kind}`).toBe(entry[`${kind}Sha256`]);
      }
    }
  });

  it("tries this site first, then the public gateways", () => {
    expect(circuitGatewayUrls("https://underpass.example")[0]).toBe(
      "https://underpass.example/circuits",
    );
    expect(circuitGatewayUrls(undefined).every((u) => u.startsWith("https://"))).toBe(true);
  });
});
