"use client";

import { canBridge } from "@underpass/core";
import { Card, ExtLink, Notice, PageHead, Row } from "@/components/app/ui";
import { NotifyToggle } from "@/components/app/notify-toggle";
import { UnlockInline } from "@/components/app/unlock";
import { VaultBackup } from "@/components/app/vault-backup";
import { network } from "@/lib/network";
import { notifyNetwork } from "@/lib/notify";
import { bscRpcUrl, poolAccountRpcUrl, walletRpcUrl } from "@/lib/rpc";
import { useSession } from "@/lib/session";
import { Roll } from "@/components/landing/roll";

export default function SettingsPage() {
  const s = useSession();
  const pools = network.privacyPools;
  return (
    <>
      <PageHead title="Settings" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <p className="eyebrow mb-2">Network</p>
          <Row k="Build" v={network.network} />
          <Row k="BNB Chain" v={`${network.bsc.name} (${String(network.bsc.id)})`} />
          <Row k="Zcash" v={network.zcash.name} />
          <Row k="Transfers" v={canBridge(network) ? "on" : "off"} />
          {!canBridge(network) && (
            <div className="mt-4">
              <Notice tone="warn">{Object.values(network.unavailable).join(" ")}</Notice>
            </div>
          )}
        </Card>
        <Card>
          <p className="eyebrow mb-2">Services</p>
          <Row
            k="Privacy Pools entrypoint"
            v={
              pools ? (
                <ExtLink href={`https://bscscan.com/address/${pools.contracts.entrypoint}`}>
                  {pools.contracts.entrypoint.slice(0, 10)}…
                </ExtLink>
              ) : (
                "unavailable"
              )
            }
          />
          <Row k="ASP" v={pools?.aspUrl.replace("https://", "") ?? "—"} />
          <Row k="Relayer" v={pools ? "0xbow relayer" : "—"} mono={false} />
          <Row
            k="1Click"
            v={network.oneClickUrl ? "via this site (partner key server-side)" : "unavailable"}
            mono={false}
          />
          <Row k="RPC, one-time addresses" v={new URL(bscRpcUrl).host} />
          <Row k="RPC, your wallet" v={new URL(walletRpcUrl).host} />
          <Row
            k="RPC, your pool account"
            v={
              poolAccountRpcUrl === bscRpcUrl
                ? `${new URL(walletRpcUrl).host}; pool events from ${new URL(bscRpcUrl).host}`
                : new URL(poolAccountRpcUrl).host
            }
          />
          {poolAccountRpcUrl === bscRpcUrl && (
            <p className="mt-3 text-xs text-faint">
              The pool&apos;s event queries name only the pool, so they go to the one-time
              addresses&apos; provider. It still sees your IP address asking for them.
            </p>
          )}
        </Card>
        {notifyNetwork && (
          <Card className="lg:col-span-2">
            <p className="eyebrow mb-3">Notifications</p>
            <NotifyToggle variant="setting" />
          </Card>
        )}
        <Card className="lg:col-span-2">
          <p className="eyebrow mb-2">Vault</p>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">
              <span className="text-dim">This device&apos;s vault is </span>
              <span className="font-mono">{s.vault ? "unlocked" : "locked"}</span>
            </span>
            {s.vault ? (
              <button type="button" className="btn btn-ghost" onClick={s.lock}>
                <Roll>Lock now</Roll>
              </button>
            ) : (
              <UnlockInline />
            )}
          </div>
          <div className="mt-6 border-t border-line pt-6">
            <VaultBackup />
          </div>
        </Card>
      </div>
    </>
  );
}
