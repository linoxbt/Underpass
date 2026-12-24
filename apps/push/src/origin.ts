/**
 * True unless the request shows it comes from one of Underpass's own pages: browsers send
 * `Sec-Fetch-Site: same-origin` on every same-origin fetch, and an Origin on every POST.
 * A request with neither (a bare script) is refused too. A script can still forge both, so
 * this only stops other sites' pages; the per-IP rate limit and the site-wide daily budget
 * (budget.ts) are the real bound.
 */
export function crossSite(req: Request, url: URL): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return true;
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== url.host) return true;
    } catch {
      return true;
    }
  }
  return site !== "same-origin" && !origin;
}
