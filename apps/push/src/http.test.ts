import { describe, expect, it } from "vitest";
import { secondsToUtcMidnight, secure, secured, SECURITY_HEADERS, text } from "./http";

describe("secure", () => {
  it("adds the security headers to every response, plain text included", async () => {
    const handler = secured(() => text("Not allowed", 403));
    const r = await handler();
    expect(r.status).toBe(403);
    expect(await r.text()).toBe("Not allowed");
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) expect(r.headers.get(k)).toBe(v);
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(r.headers.get("strict-transport-security")).toContain("includeSubDomains");
  });

  it("keeps the response's own headers and drops the body of a 204", () => {
    const r = secure(new Response(null, { status: 204, headers: { "cache-control": "no-store" } }));
    expect(r.status).toBe(204);
    expect(r.body).toBeNull();
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
  });
});

describe("secondsToUtcMidnight", () => {
  it("counts to the next UTC midnight", () => {
    expect(secondsToUtcMidnight(Date.parse("2026-12-24T23:59:00Z"))).toBe(60);
    expect(secondsToUtcMidnight(Date.parse("2026-12-24T00:00:00Z"))).toBe(86_400);
  });
});
