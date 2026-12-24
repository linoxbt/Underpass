"use client";

import { useEffect, useState } from "react";
import type { TrailTx } from "@/lib/trail";

/** A row read straight from a public node or indexer in the visitor's browser. */
type Row = [string, string];
type Check =
  | { state: "loading" }
  | { state: "ok"; source: string; rows: Row[]; block?: number }
  | { state: "fail"; why: string };

const BSC = "https://bsc-dataseed.bnbchain.org";
const NEAR = ["https://rpc.mainnet.near.org", "https://archival-rpc.mainnet.near.org"];
const USDT = "0x55d398326f99059ff775485246999027b3197955";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const short = (a: string) => (a.length > 14 ? `${a.slice(0, 8)}…${a.slice(-6)}` : a);
const utc = (sec: number) =>
  new Date(sec * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC";
const units = (v: bigint, d: number, dp = 8) => {
  const s = v.toString().padStart(d + 1, "0");
  return `${s.slice(0, -d)}.${s.slice(-d).slice(0, dp)}`.replace(/\.?0+$/, "") || "0";
};

async function rpc(url: string, method: string, params: unknown) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await r.json()) as { result?: unknown; error?: { message?: string } };
  if (j.error || j.result == null) throw new Error(j.error?.message ?? "not found");
  return j.result as Record<string, unknown>;
}

async function checkBnb(hash: string): Promise<Check> {
  const [tx, rc] = await Promise.all([
    rpc(BSC, "eth_getTransactionByHash", [hash]),
    rpc(BSC, "eth_getTransactionReceipt", [hash]),
  ]);
  const block = Number(rc.blockNumber as string);
  const b = await rpc(BSC, "eth_getBlockByNumber", [rc.blockNumber, false]);
  const rows: Row[] = [
    ["Status", rc.status === "0x1" ? "Succeeded" : "Failed"],
    ["Block", block.toLocaleString("en-US")],
    ["Time", utc(Number(b.timestamp as string))],
    ["From", short(tx.from as string)],
    ["To", short(tx.to as string)],
  ];
  const value = BigInt(tx.value as string);
  if (value > 0n) rows.push(["BNB sent", `${units(value, 18)} BNB`]);
  for (const l of rc.logs as { address: string; topics: string[]; data: string }[]) {
    if (l.address.toLowerCase() === USDT && l.topics[0] === TRANSFER)
      rows.push([
        "USDT moved",
        `${units(BigInt(l.data), 18, 2)} USDT to ${short("0x" + l.topics[2]!.slice(26))}`,
      ]);
  }
  return { state: "ok", source: "BNB Chain node (bsc-dataseed.bnbchain.org)", rows, block };
}

async function checkZec(hash: string): Promise<Check> {
  const r = await fetch(`https://api.blockchair.com/zcash/dashboards/transaction/${hash}`);
  const j = (await r.json()) as {
    data?: Record<string, { transaction: Record<string, number | string> }>;
  };
  const t = j.data?.[hash]?.transaction;
  if (!t) throw new Error("not found");
  const delta = Number(t.shielded_value_delta);
  return {
    state: "ok",
    source: "Blockchair's Zcash index",
    block: Number(t.block_id),
    rows: [
      ["Block", Number(t.block_id).toLocaleString("en-US")],
      ["Time", `${String(t.time)} UTC`],
      ["Transparent inputs", String(t.input_count)],
      ["Transparent outputs", String(t.output_count)],
      [
        delta < 0 ? "Out of the shielded pool" : "Into the shielded pool",
        `${units(BigInt(Math.abs(delta)), 8)} ZEC`,
      ],
      ["Fee", `${units(BigInt(t.fee ?? 0), 8)} ZEC`],
    ],
  };
}

async function checkNear(hash: string, signer = "intents.near"): Promise<Check> {
  let last: unknown;
  for (const url of NEAR) {
    try {
      const r = await rpc(url, "tx", {
        tx_hash: hash,
        sender_account_id: signer,
        wait_until: "NONE",
      });
      const tx = r.transaction as {
        signer_id: string;
        receiver_id: string;
        actions: Record<string, { method_name?: string }>[];
      };
      const st = r.status as Record<string, unknown>;
      const method = tx.actions.map((a) => a.FunctionCall?.method_name).find(Boolean);
      const rows: Row[] = [
        ["Status", "SuccessValue" in st ? "Succeeded" : "Failure" in st ? "Failed" : "Pending"],
        ["Signer", tx.signer_id],
        ["Receiver", tx.receiver_id],
      ];
      if (method) rows.push(["Method", method]);
      return {
        state: "ok",
        source: url.includes("archival") ? "NEAR archival node" : "NEAR public node",
        rows,
      };
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error("not found");
}

/** Reads the transaction from the chain itself, so a visitor does not have to trust the record. */
export function TxCheck({ tx }: { tx: TrailTx }) {
  const [check, setCheck] = useState<Check>({ state: "loading" });
  useEffect(() => {
    let live = true;
    const run =
      tx.chain === "bnb"
        ? checkBnb
        : tx.chain === "zec"
          ? checkZec
          : (h: string) => checkNear(h, tx.signer);
    run(tx.hash)
      .then((c) => live && setCheck(c))
      .catch(
        (e: unknown) =>
          live && setCheck({ state: "fail", why: e instanceof Error ? e.message : "no answer" }),
      );
    return () => {
      live = false;
    };
  }, [tx.chain, tx.hash]);

  const recorded = Number(tx.facts.find(([k]) => k === "Block")?.[1]);
  return (
    <div className="rounded-2xl border border-line p-4">
      <h2 className="eyebrow">Checked live, now</h2>
      {check.state === "loading" && <p className="mt-3 text-sm text-faint">Reading the chain…</p>}
      {check.state === "fail" && (
        <p className="mt-3 text-sm text-dim">
          {tx.chain === "near"
            ? "NEAR's nodes did not return this transaction just now. Open it on NearBlocks below."
            : `The public node did not answer (${check.why}). Open it in the explorer below.`}
        </p>
      )}
      {check.state === "ok" && (
        <>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
            {check.rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-faint">{k}</dt>
                <dd className="font-mono text-xs leading-5 break-all text-fg">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-faint">
            From {check.source}, in your browser.
            {check.block && recorded
              ? check.block === recorded
                ? " Same block as the record."
                : " Block differs from the record."
              : ""}
          </p>
        </>
      )}
    </div>
  );
}
