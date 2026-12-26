"use client";

import { canBridge } from "@underpass/core";
import { useAccount } from "wagmi";
import { Card, ExtLink, Eyebrow, Notice, PageHead, Row } from "@/components/app/ui";
import { NotifyToggle, useNotifyState } from "@/components/app/notify-toggle";
import { LockScreen } from "@/components/app/unlock";
import { VaultBackup } from "@/components/app/vault-backup";
import { network } from "@/lib/network";
import { notifyNetwork } from "@/lib/notify";
import { bscRpcUrl, poolAccountRpcUrl, walletRpcUrl } from "@/lib/rpc";
import { useSession } from "@/lib/session";

export default function SettingsPage() {
  const s = useSession();
  const { address } = useAccount();
  const notify = useNotifyState();
  const pools = network.privacyPools;
  return (
    <>
      <PageHead title="Settings" about="settings" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <Eyebrow about="network" className="mb-2">
            Network
          </Eyebrow>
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
          <Eyebrow about="services" className="mb-2">
            Services
          </Eyebrow>
          <Row
            k="Privacy Pools"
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
          <Row k="Relayer" v={pools ? "0xbow" : "—"} mono={false} />
          <Row k="1Click" v={network.oneClickUrl ? "on" : "unavailable"} mono={false} />
          <Row k="RPC" v={new URL(bscRpcUrl).host} />
          <Row k="Wallet RPC" v={new URL(walletRpcUrl).host} />
          <Row
            k="Pool RPC"
            v={
              poolAccountRpcUrl === bscRpcUrl
                ? new URL(walletRpcUrl).host
                : new URL(poolAccountRpcUrl).host
            }
          />
        </Card>
        {/* Notifications can be turned off without the vault, never on. */}
        {notifyNetwork && (s.vault || notify.on) && (
          <Card className="lg:col-span-2">
            <Eyebrow about="notifications" className="mb-3">
              Notifications
            </Eyebrow>
            <NotifyToggle variant="setting" />
          </Card>
        )}
        {s.vault || !address ? (
          <Card className="lg:col-span-2">
            <Eyebrow about="vault" className="mb-2">
              Vault
            </Eyebrow>
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-sm">
                {s.vault && !s.device ? "Unlocked" : "This browser"}
              </span>
              {s.vault && !s.device && (
                <button type="button" className="btn btn-ghost" onClick={s.lock}>
                  Lock
                </button>
              )}
            </div>
            <div className="mt-6 border-t border-line pt-6">
              <VaultBackup />
            </div>
          </Card>
        ) : null}
        {address && s.locked && <LockScreen title="Vault" />}
      </div>
    </>
  );
}
