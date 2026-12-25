/**
 * Wallet, RPC and viem errors as one plain sentence, with the raw text kept for a "Details"
 * disclosure. Messages Underpass writes itself are short and pass through unchanged.
 */
export type PlainError = { text: string; detail: string | null };

const KNOWN: [RegExp, string][] = [
  [
    /user rejected|user denied|rejected the request|request rejected|user cancel/i,
    "Declined. Nothing was sent.",
  ],
  [/insufficient funds/i, "Not enough BNB."],
  [
    /nonce too low|replacement transaction underpriced|nonce has already been used/i,
    "Another transaction is pending. Try again after it.",
  ],
  [
    /does not match the target chain|chain mismatch|wrong network|unsupported chain id/i,
    "Switch to BNB Chain.",
  ],
  [/\b429\b|rate.?limit|too many requests/i, "Network busy. Try again."],
  [/timed? ?out|timeout|took too long/i, "No answer. Try again."],
  [
    /failed to fetch|fetch failed|networkerror|network error|econn|enotfound|http request failed|load failed/i,
    "No connection. Try again.",
  ],
  [/execution reverted|reverted/i, "Refused. Nothing moved."],
];

/** Signs that a message is a library dump rather than a sentence for people. */
const DUMP =
  /Request Arguments:|Raw Call Arguments:|Contract Call:|Details:|Docs:|Version: viem|\n/;

const MAX = 160;

export function plainError(e: unknown): PlainError {
  const raw = (e instanceof Error ? e.message : String(e ?? "")).trim();
  if (!raw) return { text: "Something went wrong. Try again.", detail: null };
  const short = raw.length <= MAX && !DUMP.test(raw);
  // Underpass's own messages say whether anything was sent; keep them as written.
  if (short && /Nothing was sent|Nothing moved|Underpass/i.test(raw))
    return { text: raw, detail: null };
  for (const [re, text] of KNOWN) if (re.test(raw)) return { text, detail: raw };
  if (short) return { text: raw, detail: null };
  const first = (raw.split("\n")[0] ?? raw).trim();
  const cut =
    first.length <= MAX ? first : `${first.slice(0, first.lastIndexOf(" ", MAX - 1) || MAX - 1)}…`;
  return { text: cut, detail: raw };
}
