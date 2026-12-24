import { describe, expect, it } from "vitest";
import { crossSite } from "./origin";

const url = new URL("https://underpass.linoxbt.tech/api/push/subscription");
const req = (h: Record<string, string>) => new Request(url, { method: "POST", headers: h });

describe("crossSite", () => {
  it("lets Underpass's own pages through", () => {
    expect(crossSite(req({ "sec-fetch-site": "same-origin" }), url)).toBe(false);
    expect(crossSite(req({ origin: "https://underpass.linoxbt.tech" }), url)).toBe(false);
  });
  it("refuses another site, and a request that shows no origin", () => {
    expect(crossSite(req({ "sec-fetch-site": "cross-site" }), url)).toBe(true);
    expect(crossSite(req({ origin: "https://evil.example" }), url)).toBe(true);
    expect(crossSite(req({}), url)).toBe(true);
  });
});
