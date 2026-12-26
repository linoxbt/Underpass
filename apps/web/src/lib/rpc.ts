import { fallback, http, type Transport } from "viem";
import { env } from "./env";
import { network } from "./network";

const mainnet = network.bsc.id === 56;

/**
 * JSON-RPC endpoint for one-time addresses, broadcasts and the Privacy Pools SDK. Note
 * discovery reads history from the ASP, so any RPC works; publicnode answered reliably in
 * the first live checks where viem's default did not.
 */
export const bscRpcUrl =
  env.NEXT_PUBLIC_BSC_RPC_URL ??
  (mainnet ? "https://bsc-rpc.publicnode.com" : "https://bsc-testnet-rpc.publicnode.com");

/**
 * JSON-RPC endpoint for reads about the user's own wallet (its balance, whether it is a
 * contract). A different provider from `bscRpcUrl`, so neither sees both the wallet and its
 * one-time addresses. Transactions the wallet signs go through the wallet's own RPC.
 */
export const walletRpcUrl =
  env.NEXT_PUBLIC_BSC_WALLET_RPC_URL ??
  (mainnet
    ? "https://bsc-dataseed.bnbchain.org"
    : "https://data-seed-prebsc-1-s1.bnbchain.org:8545");

/**
 * RPC for the user's own Privacy Pools account. The SDK reads it as the owner (contract calls
 * "from" the wallet, receipts of its deposits) and syncs the pool's Merkle trees with event
 * queries in 10,000-block windows. bnbchain's public dataseed refuses event queries, so the
 * account uses a wallet RPC only when one is configured, and the read RPC otherwise.
 */
export const poolAccountRpcUrl = env.NEXT_PUBLIC_BSC_WALLET_RPC_URL ?? bscRpcUrl;

/**
 * Public RPCs refuse requests now and then: rate limits, and BNB's dataseed answers 403 to
 * some requests at random. A single refused contract read fails a whole step (the keystore
 * check, a deposit), so every request is retried with backoff (about 12 s in all), and then
 * tried on the next endpoint in the list.
 */
const RETRY = { retryCount: 5, retryDelay: 400 } as const;

/**
 * A public RPC is many nodes behind one address. One names the newest block, and the next, a
 * block or two behind, refuses an event query up to it ("block range extends beyond current
 * head block"). viem takes that for a bad request and never retries it, which failed every
 * withdrawal it hit. The block is real, so the same query is asked again until the node has it.
 */
const BEHIND =
  /beyond (the )?(current )?head|block range extends|after (the )?last (accepted )?block/i;
const BEHIND_TRIES = 15;

export function patientLogs(inner: Transport, waitMs = 600): Transport {
  return (params) => {
    const t = inner(params);
    const request = async (args: { method: string }) => {
      for (let tries = 0; ; tries++) {
        try {
          return await t.request(args as never);
        } catch (e) {
          const text =
            e instanceof Error
              ? `${e.message} ${String((e as { details?: unknown }).details ?? "")}`
              : "";
          if (args.method !== "eth_getLogs" || tries >= BEHIND_TRIES || !BEHIND.test(text)) throw e;
          await new Promise((r) => setTimeout(r, waitMs));
        }
      }
    };
    return { ...t, request: request as typeof t.request };
  };
}

function transportFor(urls: readonly string[]): Transport {
  const list = [...new Set(urls)].map((u) => patientLogs(http(u, RETRY)));
  const [only] = list;
  return list.length === 1 && only ? only : fallback(list, { rank: false });
}

/** One-time addresses and public reads: only the read RPC, so they never reach the wallet's. */
export const readTransport = transportFor([bscRpcUrl]);

/**
 * A second wallet-side provider for when the first refuses. Never the read RPC: a fallback
 * there would hand the wallet to the provider that also sees the one-time addresses.
 */
const walletFallbackUrl = mainnet ? "https://bsc.drpc.org" : undefined;

/** The user's wallet: its own RPC, then another wallet-side provider. */
export const walletTransport = transportFor(
  walletFallbackUrl && !env.NEXT_PUBLIC_BSC_WALLET_RPC_URL
    ? [walletRpcUrl, walletFallbackUrl]
    : [walletRpcUrl],
);

/**
 * Requests that say nothing about who is asking. The SDK's event queries name only the pool
 * contract and a block range, the same windows for every user, so they can go to the read
 * RPC, the only free BNB provider that serves them.
 */
const ANONYMOUS_METHODS: ReadonlySet<string> = new Set([
  "eth_getLogs",
  "eth_blockNumber",
  "eth_chainId",
]);

/**
 * Sends `ANONYMOUS_METHODS` through `anonymous` and everything else through `account`. The
 * account's own reads (contract calls "from" the wallet, its deposit receipts) then never reach
 * the provider that also sees the one-time addresses.
 */
export function splitTransport(anonymous: Transport, account: Transport): Transport {
  return (params) => {
    const a = anonymous(params);
    const b = account(params);
    return {
      ...b,
      config: { ...b.config, key: "split", name: "Split by method" },
      request: ((args: { method: string }) =>
        (ANONYMOUS_METHODS.has(args.method) ? a : b).request(args as never)) as typeof b.request,
    };
  };
}

/**
 * The user's own pool account. With a configured wallet RPC that serves event queries, all of
 * it goes there. Otherwise its event queries go to the read RPC and every other read to the
 * wallet's own providers, so the read provider never sees the wallet's address.
 */
export const poolAccountTransport = env.NEXT_PUBLIC_BSC_WALLET_RPC_URL
  ? transportFor([poolAccountRpcUrl])
  : splitTransport(readTransport, walletTransport);
