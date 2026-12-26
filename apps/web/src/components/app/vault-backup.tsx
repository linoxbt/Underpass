"use client";

import { isTerminal } from "@underpass/core";
import { useRef, useState } from "react";
import { useSession } from "@/lib/session";
import { exportDeviceVault, isDeviceBackup, restoreDeviceBackup } from "@/lib/device-vault";
import { loadTransfers, pauseTransfer } from "@/lib/transfers";
import { isWrappedBackup, unwrapBackup, wrapBackup } from "@/lib/vault";
import { Notice } from "./ui";

type Msg = { tone: "ok" | "bad"; text: string };

/**
 * Download and restore the encrypted vault. The file holds only ciphertext that opens with
 * the same wallet's signature, and names the wallet only by a hash. Anyone who gets both the
 * file and that signature (a phishing page that asks for it, say) can read the one-time keys,
 * so the file can also be sealed under a passphrase. A vault no wallet opens has its own secret
 * in the file, so there the passphrase is needed.
 */
export function VaultBackup() {
  const s = useSession();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const vault = s.vault;
  async function download() {
    if (!vault) return;
    setBusy(true);
    setMsg(null);
    try {
      const file = s.device
        ? await wrapBackup(await exportDeviceVault(vault), passphrase)
        : passphrase
          ? await wrapBackup(await vault.exportBackup(), passphrase)
          : await vault.exportBackup();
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
      const n = (await vault.list("")).length;
      setMsg({
        tone: "ok",
        text: `Saved (${String(n)})`,
      });
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function restore(file: File) {
    setBusy(true);
    setMsg(null);
    try {
      const vault = await s.openForPay();
      let json: unknown;
      try {
        json = JSON.parse(await file.text());
      } catch {
        throw new Error("Not a backup file.");
      }
      if (isWrappedBackup(json)) {
        const pass = window.prompt("Passphrase");
        if (!pass) throw new Error("Passphrase needed.");
        json = await unwrapBackup(json, pass);
      }
      const before = new Map((await loadTransfers(vault)).map((t) => [t.id, t.updatedAt]));
      let restored: number;
      if (isDeviceBackup(json)) restored = await restoreDeviceBackup(vault, json);
      else {
        const r = await vault.restoreBackup(json);
        restored = r.added + r.updated;
      }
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
        text: `Restored ${String(restored)}`,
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
          disabled={busy || !vault || (s.device && passphrase.length < 8)}
          onClick={() => void download()}
        >
          Back up
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          Restore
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
        <span className="text-dim">
          {s.device ? "Passphrase (8+)" : "Passphrase (optional, 8+)"}
        </span>
        <input
          type="password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          autoComplete="new-password"
          className="w-full rounded-xl border border-line bg-transparent px-4 py-3 text-sm outline-none focus:border-line-strong"
        />
      </label>
      <p className="text-xs text-faint">Keep the file private.</p>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
