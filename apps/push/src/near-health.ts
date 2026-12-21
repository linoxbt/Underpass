import {
  verifyQuoteSignature,
  type OneClickQuoteResponse,
} from "@defuse-protocol/one-click-sdk-typescript";
import {
  authPayload,
  bridgeOutQuote,
  confidentialAccountId,
  DEFAULT_CONFIDENTIALITY,
  encodeErc191Signature,
  encodeVersionedNonce,
  heldZec,
  holdPayoutQuote,
  ONE_CLICK_ASSETS,
  type QuoteBody,
} from "@underpass/core";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import ua from "../../../packages/core/src/fixtures/zcash-keys-ua-pair.json";

/**
 * Live checks of the confidential path Underpass depends on, run every hour from a Netlify
 * scheduled function and published at /api/near/health. Each run does what a bridge does, up
 * to the point where money would move:
 *
 * 1. 1Click lists BNB on BNB Chain and ZEC.
 * 2. A confidential (`advanced`) quote from BNB into a Confidential Intents account (the hold),
 *    signed by 1Click's pinned ed25519 key, with the confidentiality level echoed back.
 * 3. A confidential quote for the release: ZEC out of the private account to a shielded
 *    Zcash address, also signed.
 * 4. The private-shard verifier's current nonce salt, read from `intents.near` on NEAR.
 * 5. A sign-in to a brand-new private account with an ERC-191 message (it authorizes
 *    nothing), then a read of its balances: the call a held payout makes before it pays.
 *
 * Every quote is dry (no deposit address is created) and every account is new and empty,
 * so a run moves no funds and carries nothing about any user.
 */

export type CheckId = "tokens" | "hold_quote" | "release_quote" | "salt" | "private_account";

export type CheckResult = { id: CheckId; ok: boolean; ms: number; detail: string };
export type HealthRun = { at: number; checks: CheckResult[] };

export const CHECK_LABELS: Record<CheckId, string> = {
  tokens: "1Click lists BNB and ZEC",
  hold_quote: "Signed confidential quote, BNB into a private account",
  release_quote: "Signed confidential quote, private ZEC to a shielded address",
  salt: "Private-shard nonce salt from intents.near",
  private_account: "Sign-in and balance read of a private account",
};

export type HealthDeps = {
  /** 1Click base URL. */
  upstream: string;
  /** The partner key confidential quotes need. */
  key: string | undefined;
  nearRpc?: string;
  fetch?: typeof fetch;
  now?: () => number;
};

const TIMEOUT_MS = 15_000;
/** 0.02 BNB and 0.02 ZEC: typical bridge sizes, quoted dry. */
const BNB_PROBE = 20_000_000_000_000_000n;
const ZEC_PROBE = 2_000_000n;

type Json = { status: number; body: unknown };

async function getJson(deps: HealthDeps, url: string, init: RequestInit = {}): Promise<Json> {
  const f = deps.fetch ?? fetch;
  const res = await f(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Keep text bodies for the detail line.
  }
  return { status: res.status, body };
}

const message = (body: unknown) => {
  const m = (body as { message?: unknown } | null)?.message;
  return typeof m === "string" ? m.slice(0, 120) : "";
};

async function timed(id: CheckId, run: () => Promise<string>): Promise<CheckResult> {
  const started = Date.now();
  try {
    const detail = await run();
    return { id, ok: true, ms: Date.now() - started, detail };
  } catch (e) {
    return {
      id,
      ok: false,
      ms: Date.now() - started,
      detail: (e instanceof Error ? e.message : String(e)).slice(0, 200),
    };
  }
}

/** Posts a dry quote and checks what a bridge checks before it would use one. */
async function signedQuote(deps: HealthDeps, body: QuoteBody): Promise<string> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (deps.key) headers["x-api-key"] = deps.key;
  const { status, body: raw } = await getJson(deps, `${deps.upstream}/v0/quote`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  if (status !== 200 && status !== 201) {
    throw new Error(`HTTP ${String(status)} ${message(raw)}`.trim());
  }
  // The signature covers the request and the quote, but not the confidentiality level, so the
  // echoed level is checked on its own.
  if (!verifyQuoteSignature(raw as OneClickQuoteResponse)) {
    throw new Error("the quote's ed25519 signature did not verify");
  }
  const r = raw as {
    quote?: { amountOut?: unknown; amountOutFormatted?: unknown };
    quoteRequest?: { confidentiality?: unknown; recipientType?: unknown; depositType?: unknown };
  };
  const echo = r.quoteRequest ?? {};
  if (echo.confidentiality !== DEFAULT_CONFIDENTIALITY) {
    throw new Error(`confidentiality came back as ${String(echo.confidentiality)}`);
  }
  if (echo.recipientType !== body.recipientType)
    throw new Error("the quote changed the recipient type");
  if (echo.depositType !== body.depositType) throw new Error("the quote changed the deposit type");
  const out = r.quote?.amountOutFormatted ?? r.quote?.amountOut;
  return `signed, ${DEFAULT_CONFIDENTIALITY}, out ${String(out)}`;
}

async function readSalt(deps: HealthDeps): Promise<string> {
  const { status, body } = await getJson(deps, deps.nearRpc ?? "https://rpc.mainnet.near.org", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "underpass-health",
      method: "query",
      params: {
        request_type: "call_function",
        finality: "final",
        account_id: "intents.near",
        method_name: "current_salt",
        args_base64: "e30=",
      },
    }),
  });
  const bytes = (body as { result?: { result?: unknown } } | null)?.result?.result;
  if (status !== 200 || !Array.isArray(bytes)) throw new Error(`NEAR RPC HTTP ${String(status)}`);
  const salt: unknown = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes as number[])));
  if (typeof salt !== "string" || !/^[0-9a-f]{8}$/i.test(salt)) throw new Error("malformed salt");
  return salt;
}

/** Runs every check once. Checks are independent: one failing does not skip the others. */
export async function runHealthChecks(deps: HealthDeps): Promise<HealthRun> {
  const now = deps.now ?? Date.now;
  const at = now();
  const account = privateKeyToAccount(generatePrivateKey());
  const holdAccount = confidentialAccountId(account.address);
  let salt: string | undefined;

  const checks: CheckResult[] = [];
  checks.push(
    await timed("tokens", async () => {
      const { status, body } = await getJson(deps, `${deps.upstream}/v0/tokens`);
      if (status !== 200 || !Array.isArray(body)) throw new Error(`HTTP ${String(status)}`);
      const ids = new Set((body as { assetId?: unknown }[]).map((t) => t.assetId));
      for (const [name, id] of [
        ["BNB", ONE_CLICK_ASSETS.bnb],
        ["ZEC", ONE_CLICK_ASSETS.zec],
      ] as const) {
        if (!ids.has(id)) throw new Error(`${name} (${id}) is not listed`);
      }
      return `${String(body.length)} tokens, BNB and ZEC listed`;
    }),
  );
  checks.push(
    await timed("hold_quote", () =>
      signedQuote(
        deps,
        bridgeOutQuote({
          dry: true,
          now: at,
          amountWei: BNB_PROBE,
          zcashRecipient: ua.shieldedOnly,
          refundTo: account.address,
          hold: { nearAccount: holdAccount },
        }),
      ),
    ),
  );
  checks.push(
    await timed("release_quote", () =>
      signedQuote(
        deps,
        holdPayoutQuote({
          dry: true,
          now: at,
          amountZec: ZEC_PROBE,
          account: holdAccount,
          zcashRecipient: ua.shieldedOnly,
        }),
      ),
    ),
  );
  checks.push(
    await timed("salt", async () => {
      salt = await readSalt(deps);
      return `salt ${salt}`;
    }),
  );
  checks.push(
    await timed("private_account", async () => {
      const start = now();
      const nonce = encodeVersionedNonce({
        salt: salt ?? (await readSalt(deps)),
        startMs: start,
        deadlineMs: start + 5 * 60_000,
        random7: crypto.getRandomValues(new Uint8Array(7)),
      });
      const payload = authPayload({
        signerId: holdAccount,
        deadline: new Date(start + 5 * 60_000),
        nonce,
      });
      const signature = encodeErc191Signature(await account.signMessage({ message: payload }));
      const auth = await getJson(deps, `${deps.upstream}/v0/auth/authenticate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ signedData: { standard: "erc191", payload, signature } }),
      });
      const token = (auth.body as { accessToken?: unknown } | null)?.accessToken;
      if (auth.status >= 300 || typeof token !== "string") {
        throw new Error(`sign-in HTTP ${String(auth.status)} ${message(auth.body)}`.trim());
      }
      const balances = await getJson(deps, `${deps.upstream}/v0/account/balances`, {
        headers: { authorization: `Bearer ${token}` },
      });
      if (balances.status !== 200) throw new Error(`balances HTTP ${String(balances.status)}`);
      const zec = heldZec(balances.body);
      if (zec !== 0n) throw new Error("a brand-new account reported a balance");
      return "signed in with ERC-191, balances read (empty, as expected)";
    }),
  );
  return { at, checks };
}

/** Runs kept: two weeks of hourly runs. */
export const MAX_RUNS = 24 * 14;

/** Adds a run to the history, newest first, keeping at most {@link MAX_RUNS}. */
export function appendRun(history: readonly HealthRun[], run: HealthRun): HealthRun[] {
  return [run, ...history].slice(0, MAX_RUNS);
}

export type CheckSummary = {
  id: CheckId;
  label: string;
  ok: boolean;
  detail: string;
  ms: number;
  /** Share of runs in the history where this check passed, 0 to 1. */
  uptime: number;
  runs: number;
};

/** The latest result of each check and its pass rate over the history. */
export function summarize(history: readonly HealthRun[]): {
  lastRun: number | null;
  checks: CheckSummary[];
} {
  const latest = history[0];
  if (!latest) return { lastRun: null, checks: [] };
  return {
    lastRun: latest.at,
    checks: latest.checks.map((c) => {
      const all = history.flatMap((r) => r.checks.filter((x) => x.id === c.id));
      const passed = all.filter((x) => x.ok).length;
      return {
        id: c.id,
        label: CHECK_LABELS[c.id],
        ok: c.ok,
        detail: c.detail,
        ms: c.ms,
        uptime: all.length ? passed / all.length : 0,
        runs: all.length,
      };
    }),
  };
}
