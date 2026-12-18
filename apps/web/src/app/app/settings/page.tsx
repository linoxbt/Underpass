"use client";

import { canBridge } from "@underpass/core";
import { Card, ExtLink, Notice, PageHead, Row } from "@/components/app/ui";
import { NotifyToggle } from "@/components/app/notify-toggle";
import { VaultBackup } from "@/components/app/vault-backup";
import { network } from "@/lib/network";
import { notifyNetwork } from "@/lib/notify";
import { hasPartnerKey } from "@/lib/oneclick";
import { useSession } from "@/lib/session";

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
          <Row k="Bridge" v={canBridge(network) ? "on" : "off"} />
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
          <Row k="1Click" v={network.oneClickUrl?.replace("https://", "") ?? "unavailable"} />
          <Row k="1Click partner key" v={hasPartnerKey() ? "set" : "missing"} />
        </Card>
        {notifyNetwork && (
          <Card className="lg:col-span-2">
            <p className="eyebrow mb-3">Notifications</p>
            <NotifyToggle variant="setting" />
          </Card>
        )}
        <Card className="lg:col-span-2">
          <p className="eyebrow mb-2">Vault</p>
          <div className="flex items-center gap-3">
            <span className="font-mono text-sm">{s.vault ? "unlocked" : "locked"}</span>
            {s.vault && (
              <button type="button" className="btn btn-ghost" onClick={s.lock}>
                Lock now
              </button>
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
