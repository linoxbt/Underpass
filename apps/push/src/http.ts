/**
 * Headers every function response carries. Netlify's `[[headers]]` rules cover the static
 * site, not function responses, so the functions set their own: nothing they send can be
 * sniffed into HTML, framed, or followed by a referrer, and a browser treats any body as a
 * sandboxed document with no rights to load anything.
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
};

/** Statuses whose response must have no body; `new Response(body, { status })` throws for them. */
const NO_BODY = new Set([101, 103, 204, 205, 304]);

export function bodyless(status: number): boolean {
  return NO_BODY.has(status);
}

/** The same response with the security headers set (they replace any of the same name). */
export function secure(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  return new Response(bodyless(res.status) ? null : res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

/** Wraps a function handler so every response it returns carries the security headers. */
export function secured<A extends unknown[]>(
  handler: (...args: A) => Response | Promise<Response>,
): (...args: A) => Promise<Response> {
  return async (...args: A) => secure(await handler(...args));
}

/** A plain-text answer, for the push-subscription endpoint's short errors. */
export function text(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Seconds until the next UTC midnight, for a Retry-After on a spent daily budget. */
export function secondsToUtcMidnight(now = Date.now()): number {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - now) / 1000));
}
