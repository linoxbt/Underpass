"use client";

import { useRef, useState } from "react";
import { useSession } from "@/lib/session";
import { Notice } from "./ui";

type Msg = { tone: "ok" | "bad"; text: string };

/**
 * Download and restore the encrypted vault. The file holds only ciphertext: it opens with
 * the same wallet's signature and nothing else, so it is safe to keep in ordinary storage.
 */
export function VaultBackup() {
  const s = useSession();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);
  const vault = s.vault;
  if (!vault) {
    return <p className="text-sm text-dim">Unlock to back up or restore this vault.</p>;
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
      a.download = `underpass-vault-${vault.owner.slice(2, 8).toLowerCase()}-${new Date()
        .toISOString()
        .slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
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
      const r = await vault.restoreBackup(json);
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
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
