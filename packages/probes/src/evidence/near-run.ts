import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  GenerateSwapTransferIntentRequest,
  IntentStandardEnum,
  MultiPayloadErc191,
  OneClickService,
  OpenAPI,
  SubmitSwapTransferIntentRequest,
  verifyQuoteSignature,
  type OneClickQuoteResponse,
  type QuoteRequest,
} from "@defuse-protocol/one-click-sdk-typescript";
import {
  authPayload,
  bridgeOutQuote,
  checkPayoutIntent,
  checkQuote,
  confidentialAccountId,
  encodeErc191Signature,
  encodeVersionedNonce,
  heldZec,
  holdPayoutQuote,
  type QuoteBody,
} from "@underpass/core";
import {
  createPublicClient,
  createWalletClient,
  formatEther,
  http,
  isAddress,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bsc } from "viem/chains";

/**
 * A real, small, mainnet run of the confidential path Underpass's bridge out uses, recorded as
 * evidence anyone can check on BscScan, NEAR and a Zcash explorer:
 *
 *   BNB on BNB Chain ── 1Click, confidentiality "advanced" ──▶ ZEC in a Confidential Intents
 *   account on NEAR's private shard ── ERC-191 intent signed by the one-time key ──▶ shielded ZEC
 *
 * It uses Underpass's own code for every check: quote building (`bridgeOutQuote`,
 * `holdPayoutQuote`), the 1Click signature and echo checks, the private-account sign-in, and
 * `checkPayoutIntent` before the release is signed.
 *
 * Usage (from packages/probes):
 *   pnpm evidence:near init                 make the one-time key and print its address
 *   pnpm evidence:near run                  fund it first; then this runs every step, and can be
 *                                           re-run to resume after any interruption
 *   pnpm evidence:near sweep 0xYourAddress  send leftover BNB gas back
 *
 * Inputs: EVIDENCE_ZEC_RECIPIENT, a shielded Zcash unified address for the release (it is
 * never written to the evidence file); ONE_CLICK_API_KEY (confidential quotes need a partner
 * key); EVIDENCE_BSC_RPC (optional).
 *
 * The one-time key is kept in packages/probes/out/ (git-ignored) until the run is done.
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const STATE_FILE = join(HERE, "../../out/near-evidence/state.json");
// One file per run, never overwritten: evidence/runs/<date>-near-confidential-run.json.
const EVIDENCE_FILE = join(
  HERE,
  `../../../../evidence/runs/${new Date().toISOString().replace(/[:.]/g, "-")}-near-confidential-run.json`,
);
/**
 * With ONE_CLICK_API_KEY, 1Click is called directly. Without it, calls go through Underpass's
 * own relay, which adds the partner key on the server and forwards only the endpoints the app
 * uses, all of which this run needs. The relay serves Underpass's pages, so the run says so.
 */
const RELAY = "https://underpass.linoxbt.tech/api/1click";
const RELAY_HEADERS = { origin: "https://underpass.linoxbt.tech", "sec-fetch-site": "same-origin" };
const VIA_RELAY = !process.env.ONE_CLICK_API_KEY;
const ONE_CLICK = VIA_RELAY ? RELAY : "https://1click.chaindefuser.com";
const BASE_HEADERS: Record<string, string> = VIA_RELAY
  ? RELAY_HEADERS
  : { "X-API-Key": process.env.ONE_CLICK_API_KEY ?? "" };
const PUBLIC_STATUS = "https://1click.chaindefuser.com/v0/status?depositAddress=";
const NEAR_RPC = "https://rpc.mainnet.near.org";
const BSC_RPC = process.env.EVIDENCE_BSC_RPC ?? "https://bsc-rpc.publicnode.com";
/** Gas kept back for the one BNB transfer; the rest is bridged. */
const GAS_LIMIT = 21_000n;
const POLL_MS = 10_000;
const SWAP_TIMEOUT_MS = 30 * 60_000;

type Step = { at: string; [k: string]: unknown };
type State = {
  key: Hex;
  address: Hex;
  account: string;
  deposit?: {
    quote: QuoteBody;
    depositAddress: string;
    amountIn: string;
    quotedOut: string;
    txHash?: Hex;
  };
  held?: string;
  release?: { quote: QuoteBody; depositAddress: string; intentHash?: string };
  log: Step[];
};

const now = () => new Date().toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function load(): Promise<State | null> {
  try {
    return JSON.parse(await readFile(STATE_FILE, "utf8")) as State;
  } catch {
    return null;
  }
}

async function save(s: State): Promise<void> {
  await mkdir(dirname(STATE_FILE), { recursive: true });
  await writeFile(STATE_FILE, JSON.stringify(s, null, 2), { mode: 0o600 });
}

function note(s: State, what: string, extra: Record<string, unknown> = {}): void {
  s.log.push({ at: now(), what, ...extra });
  console.log(`· ${what}`, Object.keys(extra).length ? extra : "");
}

function configure(): void {
  OpenAPI.BASE = ONE_CLICK;
  OpenAPI.HEADERS = BASE_HEADERS;
  if (VIA_RELAY) console.log("No ONE_CLICK_API_KEY: calling 1Click through Underpass's relay.");
}

/** A live quote, used only if 1Click signed it and it echoes exactly what was asked. */
async function signedQuote(body: QuoteBody) {
  const raw: unknown = await OneClickService.getQuote(body as unknown as QuoteRequest);
  if (!verifyQuoteSignature(raw as OneClickQuoteResponse)) {
    throw new Error("1Click's quote failed its ed25519 signature check");
  }
  const q = checkQuote(raw, body, Date.now());
  if (!q.depositAddress) throw new Error("1Click's live quote came without a deposit address");
  return { ...q, depositAddress: q.depositAddress };
}

async function waitForSwap(depositAddress: string, label: string) {
  const started = Date.now();
  for (;;) {
    const r = await OneClickService.getExecutionStatus(depositAddress);
    console.log(`  ${label}: ${r.status}`);
    const status: string = r.status;
    if (status === "SUCCESS") return r;
    if (status === "REFUNDED" || status === "FAILED") {
      throw new Error(`${label} ended ${r.status}: ${r.swapDetails.refundReason ?? ""}`);
    }
    if (Date.now() - started > SWAP_TIMEOUT_MS) throw new Error(`${label} still ${r.status}`);
    await sleep(POLL_MS);
  }
}

async function nearSalt(): Promise<string> {
  const res = await fetch(NEAR_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "u",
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
  const body = (await res.json()) as { result?: { result?: number[] } };
  const bytes = body.result?.result;
  if (!bytes) throw new Error("NEAR RPC did not return the salt");
  return JSON.parse(new TextDecoder().decode(new Uint8Array(bytes))) as string;
}

/** Signs in to the private account with the one-time key and reads its ZEC. */
async function readHeld(s: State): Promise<bigint> {
  const account = privateKeyToAccount(s.key);
  const start = Date.now();
  const payload = authPayload({
    signerId: s.account,
    deadline: new Date(start + 5 * 60_000),
    nonce: encodeVersionedNonce({
      salt: await nearSalt(),
      startMs: start,
      deadlineMs: start + 5 * 60_000,
      random7: crypto.getRandomValues(new Uint8Array(7)),
    }),
  });
  const signature = encodeErc191Signature(await account.signMessage({ message: payload }));
  const auth = await fetch(`${ONE_CLICK}/v0/auth/authenticate`, {
    method: "POST",
    headers: { ...BASE_HEADERS, "content-type": "application/json" },
    body: JSON.stringify({ signedData: { standard: "erc191", payload, signature } }),
  });
  const { accessToken } = (await auth.json()) as { accessToken?: string };
  if (!accessToken) throw new Error(`private-account sign-in failed (HTTP ${String(auth.status)})`);
  const res = await fetch(`${ONE_CLICK}/v0/account/balances`, {
    headers: { ...BASE_HEADERS, authorization: `Bearer ${accessToken}` },
  });
  return heldZec(await res.json());
}

async function init(): Promise<void> {
  const existing = await load();
  if (existing) {
    console.log(`A run exists already. Fund ${existing.address} and run: pnpm evidence:near run`);
    return;
  }
  const key = generatePrivateKey();
  const { address } = privateKeyToAccount(key);
  await save({ key, address, account: confidentialAccountId(address), log: [] });
  console.log(`One-time address: ${address}`);
  console.log("Send it about 0.006 BNB on BNB Chain, then run: pnpm evidence:near run");
}

async function run(): Promise<void> {
  const s = await load();
  if (!s) throw new Error("No run yet: pnpm evidence:near init");
  const recipient = process.env.EVIDENCE_ZEC_RECIPIENT;
  if (!recipient || !recipient.startsWith("u1")) {
    throw new Error("Set EVIDENCE_ZEC_RECIPIENT to a shielded Zcash unified address (u1…)");
  }
  configure();
  const chain = createPublicClient({ chain: bsc, transport: http(BSC_RPC) });
  const wallet = createWalletClient({
    chain: bsc,
    transport: http(BSC_RPC),
    account: privateKeyToAccount(s.key),
  });

  // 1. Quote BNB into the private account and send it.
  if (!s.deposit?.txHash) {
    const balance = await chain.getBalance({ address: s.address });
    const gasPrice = await chain.getGasPrice();
    const amount = balance - GAS_LIMIT * gasPrice * 2n;
    if (amount <= 0n)
      throw new Error(`Fund ${s.address} first (it holds ${formatEther(balance)} BNB)`);
    const body = bridgeOutQuote({
      dry: false,
      now: Date.now(),
      amountWei: amount,
      zcashRecipient: recipient,
      refundTo: s.address,
      hold: { nearAccount: s.account },
    });
    const q = await signedQuote(body);
    s.deposit = {
      quote: body,
      depositAddress: q.depositAddress,
      amountIn: amount.toString(),
      quotedOut: q.amountOut.toString(),
    };
    note(s, "signed confidential quote", {
      depositAddress: q.depositAddress,
      zecOut: String(q.amountOut),
    });
    await save(s);
    if (!isAddress(q.depositAddress))
      throw new Error("1Click's deposit address is not an EVM address");
    const txHash = await wallet.sendTransaction({
      to: q.depositAddress,
      value: amount,
      gas: GAS_LIMIT,
      gasPrice,
    });
    s.deposit.txHash = txHash;
    note(s, "BNB sent", { bscTx: txHash, bnb: formatEther(amount) });
    await save(s);
    await chain.waitForTransactionReceipt({ hash: txHash });
    await OneClickService.submitDepositTx({ txHash, depositAddress: q.depositAddress }).catch(
      () => {},
    );
  }

  // 2. The swap into the private account.
  if (!s.held) {
    const r = await waitForSwap(s.deposit.depositAddress, "swap into the private shard");
    note(s, "held on the private shard", {
      intentHashes: r.swapDetails.intentHashes,
      nearTxHashes: r.swapDetails.nearTxHashes,
      originTx: r.swapDetails.originChainTxHashes.map((t) => t.hash),
      // The destination is a private account, so there is nothing to see on a public chain.
      destinationTx: r.swapDetails.destinationChainTxHashes.map((t) => t.hash),
    });
    s.held = (await readHeld(s)).toString();
    note(s, "private balance read by signed-in one-time key", { zatoshis: s.held });
    await save(s);
  }

  // 3. Release: a confidential quote out of the private account, paid by a signed intent.
  if (!s.release?.intentHash) {
    const held = BigInt(s.held);
    const body = holdPayoutQuote({
      dry: false,
      now: Date.now(),
      amountZec: held,
      account: s.account,
      zcashRecipient: recipient,
    });
    const q = await signedQuote(body);
    s.release = { quote: body, depositAddress: q.depositAddress };
    note(s, "signed confidential release quote", {
      depositAddress: q.depositAddress,
      zecOut: String(q.amountOut),
    });
    const { intent } = await OneClickService.generateIntent({
      type: GenerateSwapTransferIntentRequest.type.SWAP_TRANSFER,
      standard: IntentStandardEnum.ERC191,
      signerId: s.account,
      depositAddress: q.depositAddress,
    });
    if (typeof intent.payload !== "string") throw new Error("1Click returned no ERC-191 payload");
    checkPayoutIntent(intent.payload, {
      signerId: s.account,
      depositAddress: q.depositAddress,
      maxAmount: held,
      now: Date.now(),
    });
    note(
      s,
      "release intent checked: one transfer, to the quote, from this account, within the hold",
    );
    const signature = encodeErc191Signature(
      await privateKeyToAccount(s.key).signMessage({ message: intent.payload }),
    );
    const signed: MultiPayloadErc191 = {
      standard: MultiPayloadErc191.standard.ERC191,
      payload: intent.payload,
      signature,
    };
    const { intentHash } = await OneClickService.submitIntent({
      type: SubmitSwapTransferIntentRequest.type.SWAP_TRANSFER,
      signedData: signed as unknown as SubmitSwapTransferIntentRequest["signedData"],
    });
    s.release.intentHash = intentHash;
    note(s, "release intent submitted", { intentHash });
    await save(s);
  }

  const r = await waitForSwap(s.release.depositAddress, "release to shielded ZEC");
  note(s, "shielded ZEC delivered", {
    nearTxHashes: r.swapDetails.nearTxHashes,
    zcashTx: r.swapDetails.destinationChainTxHashes.map((t) => t.hash),
    zecOut: r.swapDetails.amountOutFormatted,
  });
  await save(s);
  await writeEvidence(s);
}

/** The public record: hashes, amounts and checks. No key, no recipient. */
async function writeEvidence(s: State): Promise<void> {
  const scrub = (q: QuoteBody | undefined) =>
    q && {
      ...q,
      recipient: q.recipientType === "DESTINATION_CHAIN" ? "<shielded Zcash address>" : q.recipient,
    };
  const hashes = (key: string) =>
    s.log.flatMap((l) => (Array.isArray(l[key]) ? (l[key] as string[]) : []));
  const record = {
    what: "Underpass bridge-out path on mainnet: BNB into a NEAR Confidential Intents account, then a signed release to shielded ZEC",
    note: "This run releases as soon as the swap lands, to record the path end to end. The app waits a random 2-12 hours first, and splits a large hold into parts.",
    oneTimeAddress: s.address,
    confidentialAccount: s.account,
    holdQuote: scrub(s.deposit?.quote),
    releaseQuote: scrub(s.release?.quote),
    steps: s.log,
    verify: {
      bsc: s.deposit?.txHash && `https://bscscan.com/tx/${s.deposit.txHash}`,
      oneClickHold: s.deposit && `${PUBLIC_STATUS}${s.deposit.depositAddress}`,
      oneClickRelease: s.release && `${PUBLIC_STATUS}${s.release.depositAddress}`,
      near: hashes("nearTxHashes").map((h) => `https://nearblocks.io/txns/${h}`),
      zcash: hashes("zcashTx").map((h) => `https://mainnet.zcashexplorer.app/transactions/${h}`),
    },
  };
  await mkdir(dirname(EVIDENCE_FILE), { recursive: true });
  await writeFile(EVIDENCE_FILE, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`Evidence written: ${EVIDENCE_FILE}`);
}

async function sweep(to: string | undefined): Promise<void> {
  const s = await load();
  if (!s) throw new Error("No run to sweep");
  if (!to || !isAddress(to)) throw new Error("Usage: pnpm evidence:near sweep 0xAddress");
  const chain = createPublicClient({ chain: bsc, transport: http(BSC_RPC) });
  const wallet = createWalletClient({
    chain: bsc,
    transport: http(BSC_RPC),
    account: privateKeyToAccount(s.key),
  });
  const [balance, gasPrice] = await Promise.all([
    chain.getBalance({ address: s.address }),
    chain.getGasPrice(),
  ]);
  const value = balance - GAS_LIMIT * gasPrice;
  if (value <= 0n) {
    console.log("Nothing left worth sending.");
    return;
  }
  const hash = await wallet.sendTransaction({ to, value, gas: GAS_LIMIT, gasPrice });
  console.log(`Swept ${formatEther(value)} BNB: https://bscscan.com/tx/${hash}`);
}

const [cmd, arg] = process.argv.slice(2);
async function rewrite(): Promise<void> {
  const s = await load();
  if (!s) throw new Error("No run to write up");
  await writeEvidence(s);
}

const main =
  cmd === "init"
    ? init()
    : cmd === "run"
      ? run()
      : cmd === "sweep"
        ? sweep(arg)
        : cmd === "evidence"
          ? rewrite()
          : null;
if (!main) {
  console.log("Usage: pnpm evidence:near init | run | sweep 0xAddress");
  process.exitCode = 1;
} else {
  main.catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  });
}
