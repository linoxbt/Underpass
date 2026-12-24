"use client";

import { isTerminal } from "@underpass/core";
import { useRef, useState } from "react";
import { useSession } from "@/lib/session";
import { loadTransfers, pauseTransfer } from "@/lib/transfers";
import { isWrappedBackup, unwrapBackup, wrapBackup } from "@/lib/vault";
import { Notice } from "./ui";
import { UnlockInline } from "./unlock";
import { Roll } from "@/components/landing/roll";

type Msg = { tone: "ok" | "bad"; text: string };

/**
 * Download and restore the encrypted vault. The file holds only ciphertext that opens with
 * the same wallet's signature, and names the wallet only by a hash. Anyone who gets both the
 * file and that signature (a phishing page that asks for it, say) can read the one-time keys,
 * so the file can also be sealed under a passphrase.
 */
export function VaultBackup() {
  const s = useSession();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [passphrase, setPassphrase] = useState("");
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
      const file = passphrase ? await wrapBackup(backup, passphrase) : backup;
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      // The file name names no wallet and doesn't repeat between backups of the same one.
      const tag = Array.from(crypto.getRandomValues(new Uint8Array(3)), (x) =>
        x.toString(16).padStart(2, "0"),
      ).join("");
      a.download = `underpass-vault-${new Date().toISOString().slice(0, 10)}-${tag}.json`;
      a.click();
      // Some browsers start the download after click() returns; free the blob a little later.
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      const n = backup.records.length - 1;
      setMsg({
        tone: "ok",
        text: `Backup saved: ${String(n)} encrypted record${n === 1 ? "" : "s"}${passphrase ? ", sealed with your passphrase" : ""}.`,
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
      if (isWrappedBackup(json)) {
        const pass = window.prompt("This backup is sealed with a passphrase. Enter it:");
        if (!pass) throw new Error("Restore cancelled: the backup needs its passphrase.");
        json = await unwrapBackup(json, pass);
      }
      const before = new Map((await loadTransfers(vault)).map((t) => [t.id, t.updatedAt]));
      const r = await vault.restoreBackup(json);
      // An unfinished transfer the backup added or brought forward may still be running in
      // the browser it came from. Two browsers signing for one transfer can double-send, so
      // it starts paused here until you resume it.
      for (const t of await loadTransfers(vault)) {
        const changed = !before.has(t.id) || before.get(t.id) !== t.updatedAt;
        if (changed && !isTerminal(t)) await pauseTransfer(vault, t.id);
      }
      await s.refresh();
      setMsg({
        tone: "ok",
        text: `Restored ${String(r.added)} record${r.added === 1 ? "" : "s"}, brought ${String(r.updated)} transfer${r.updated === 1 ? "" : "s"} up to date; ${String(r.kept)} already here were kept.`,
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
          <Roll>Download encrypted backup</Roll>
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <Roll>Restore from backup</Roll>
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
      <label className="grid gap-1.5 text-sm">
        <span className="text-dim">Backup passphrase (optional, 8+ characters)</span>
        <input
          type="password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          autoComplete="new-password"
          className="w-full rounded-xl border border-line bg-transparent px-4 py-3 text-sm outline-none focus:border-line-strong"
        />
      </label>
      <p className="text-xs text-faint">
        Keep the backup private: with your wallet’s signature it opens your one-time keys. Sign
        “Unlock Underpass on this device.” only on this site, since any page that gets that
        signature can open the file. A passphrase seals it a second time, so the signature alone
        isn’t enough; without the passphrase, the file can’t be restored.
      </p>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
