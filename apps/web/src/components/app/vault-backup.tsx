"use client";

import { isTerminal } from "@underpass/core";
import { keccak256, toHex } from "viem";
import { useRef, useState } from "react";
import { useSession } from "@/lib/session";
import { loadTransfers, pauseTransfer } from "@/lib/transfers";
import { Notice } from "./ui";
import { UnlockInline } from "./unlock";

type Msg = { tone: "ok" | "bad"; text: string };

/**
 * Download and restore the encrypted vault. The file holds only ciphertext that opens with
 * the same wallet's signature, but anyone who gets both the file and that signature (a
 * phishing page that asks for it, say) can read the one-time keys: keep it private.
 */
export function VaultBackup() {
  const s = useSession();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);
  const vault = s.vault;
  if (!vault) {
    return (
      <div className="grid gap-3">
        <p className="text-sm text-dim">Unlock to back up or restore this vault.</p>
        <UnlockInline />
      </div>
    );
  }

  async function download() {
    if (!vault) return;
    setBusy(true);
    setMsg(null);
    try {
      const backup = await vault.exportBackup();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      // The file name carries a hash, not the wallet address, so it names no wallet.
      const tag = keccak256(toHex(`underpass:${vault.owner.toLowerCase()}`)).slice(2, 10);
      a.download = `underpass-vault-${tag}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      // Some browsers start the download after click() returns; free the blob a little later.
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      const n = backup.records.length - 1;
      setMsg({
        tone: "ok",
        text: `Backup saved: ${String(n)} encrypted record${n === 1 ? "" : "s"}.`,
      });
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function restore(file: File) {
    if (!vault) return;
    setBusy(true);
    setMsg(null);
    try {
      let json: unknown;
      try {
        json = JSON.parse(await file.text());
      } catch {
        throw new Error("That file isn't JSON.");
      }
      const before = new Set((await loadTransfers(vault)).map((t) => t.id));
      const r = await vault.restoreBackup(json);
      // An unfinished transfer from the backup may still be running in the browser it came
      // from. Two browsers signing for one transfer can double-send, so it starts paused.
      for (const t of await loadTransfers(vault)) {
        if (!before.has(t.id) && !isTerminal(t)) await pauseTransfer(vault, t.id);
      }
      await s.refresh();
      setMsg({
        tone: "ok",
        text: `Restored ${String(r.added)} record${r.added === 1 ? "" : "s"}; ${String(r.kept)} already here were kept.`,
      });
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => void download()}
        >
          Download encrypted backup
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          Restore from backup
        </button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Vault backup file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void restore(f);
          }}
        />
      </div>
      <p className="text-xs text-faint">
        Keep the backup private: with your wallet’s signature it opens your one-time keys.
      </p>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
