import { authPayload, encodeErc191Signature, encodeVersionedNonce, heldZec } from "@underpass/core";
import { oneTimeAccount, type OneTimeKey } from "./keys";
import { network, oneClickBase } from "./network";

/**
 * Reads the ZEC a hold account really has on NEAR's private shard. 1Click shows a
 * Confidential Intents balance only to a session the account's own key signed in to, so the
 * one-time key signs an empty intent (it authorizes nothing) and the session token reads the
 * balance. Paying out what is actually there, not what the swap reported, keeps a refunded or
 * already-spent hold from being paid twice or failing on a stale amount.
 */

const NEAR_RPC = "https://rpc.mainnet.near.org";
const TIMEOUT_MS = 20_000;
const SALT_TTL_MS = 10 * 60_000;
/** A sign-in message lives this long; the verifier wants a start time near its own clock. */
const AUTH_DEADLINE_MS = 5 * 60_000;

let saltCache: { salt: string; at: number } | null = null;
const sessions = new Map<string, { token: string; expiresAt: number }>();
/** Bumped by Lock, so a sign-in that was under way then keeps no token. */
let generation = 0;

/** Lock: forgets every 1Click session token and the cached salt. */
export function clearConfidentialSessions(): void {
  generation++;
  sessions.clear();
  saltCache = null;
}

async function fetchJson(
  url: string,
  init: RequestInit,
): Promise<{ status: number; body: unknown }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal, referrerPolicy: "no-referrer" });
    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // Leave non-JSON bodies as text for the error message.
    }
    return { status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
}

/** The verifier's current nonce salt, read from `intents.near`. */
async function currentSalt(fresh = false): Promise<string> {
  if (!fresh && saltCache && Date.now() - saltCache.at < SALT_TTL_MS) return saltCache.salt;
  const { status, body } = await fetchJson(NEAR_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "underpass",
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
  if (status !== 200 || !Array.isArray(bytes)) throw new Error("NEAR RPC did not return the salt.");
  const salt: unknown = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes as number[])));
  if (typeof salt !== "string" || !/^[0-9a-f]{8}$/i.test(salt)) {
    throw new Error("NEAR RPC returned a malformed salt.");
  }
  saltCache = { salt, at: Date.now() };
  return salt;
}

async function signIn(key: OneTimeKey, account: string, freshSalt: boolean): Promise<string> {
  const gen = generation;
  const now = Date.now();
  const nonce = encodeVersionedNonce({
    salt: await currentSalt(freshSalt),
    startMs: now,
    deadlineMs: now + AUTH_DEADLINE_MS,
    random7: crypto.getRandomValues(new Uint8Array(7)),
  });
  const payload = authPayload({
    signerId: account,
    deadline: new Date(now + AUTH_DEADLINE_MS),
    nonce,
  });
  const signature = encodeErc191Signature(
    await oneTimeAccount(key).signMessage({ message: payload }),
  );
  const { status, body } = await fetchJson(`${oneClickBase() ?? ""}/v0/auth/authenticate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ signedData: { standard: "erc191", payload, signature } }),
  });
  const { accessToken, expiresIn } = (body ?? {}) as { accessToken?: unknown; expiresIn?: unknown };
  if (status >= 300 || typeof accessToken !== "string") {
    const why = (body as { message?: unknown } | null)?.message;
    throw new Error(`1Click refused the sign-in${typeof why === "string" ? `: ${why}` : ""}.`);
  }
  const ttl = typeof expiresIn === "number" ? expiresIn * 1000 : 60_000;
  if (gen === generation) {
    sessions.set(account, { token: accessToken, expiresAt: now + ttl - 30_000 });
  }
  return accessToken;
}

/** The ZEC (base units) the hold account holds on the private shard right now. */
export async function readHeldZec(key: OneTimeKey, account: string): Promise<bigint> {
  if (!oneClickBase()) throw new Error(network.unavailable.oneClick ?? "1Click unavailable");
  const cached = sessions.get(account);
  let token =
    cached && cached.expiresAt > Date.now() ? cached.token : await signIn(key, account, false);
  for (let attempt = 0; ; attempt++) {
    const { status, body } = await fetchJson(`${oneClickBase() ?? ""}/v0/account/balances`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (status === 200) return heldZec(body);
    if (status !== 401 || attempt > 0) {
      throw new Error(`1Click did not return the private balance (HTTP ${String(status)}).`);
    }
    // The session lapsed or the salt rotated: sign in once more with a fresh salt.
    sessions.delete(account);
    token = await signIn(key, account, true);
  }
}
