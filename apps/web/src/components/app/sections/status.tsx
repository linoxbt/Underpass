"use client";

import { useEffect, useState } from "react";
import { Card, ErrorNotice, Notice, SectionHead, Row } from "@/components/app/ui";
import { utcTime } from "@/lib/format";

/** What /api/near/health returns: the hourly live checks of the confidential path. */
type Check = {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
  ms: number;
  uptime: number;
  runs: number;
};
type Health = {
  lastRun: number | null;
  checks: Check[];
  recent?: { at: number; checks: { id: string; ok: boolean }[] }[];
};

function parse(raw: unknown): Health {
  const h = raw as Partial<Health> | null;
  if (!h || !Array.isArray(h.checks)) throw new Error("The live checks came back malformed.");
  return { lastRun: typeof h.lastRun === "number" ? h.lastRun : null, ...h } as Health;
}

const pct = (x: number) => `${(x * 100).toFixed(x === 1 ? 0 : 1)}%`;

export function StatusSection() {
  const [health, setHealth] = useState<Health | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    fetch("/api/near/health", { signal: AbortSignal.timeout(20_000) })
      .then(async (r) => {
        if (!r.ok) throw new Error(`The live checks are unavailable (HTTP ${String(r.status)}).`);
        return parse(await r.json());
      })
      .then(
        (h) => {
          setErr(null);
          setHealth(h);
        },
        (e: unknown) => setErr(e),
      );
  }, [attempt]);

  const all = health?.checks ?? [];
  const up = all.length > 0 && all.every((c) => c.ok);
  return (
    <>
      <SectionHead id="status" title="Status" />
      {err !== null && <ErrorNotice error={err} onRetry={() => setAttempt((n) => n + 1)} />}
      {!health && err === null && (
        <p className="text-sm text-dim" aria-live="polite">
          Loading the live checks…
        </p>
      )}
      {health && health.lastRun === null && <Notice>No checks have run yet.</Notice>}
      {health && health.lastRun !== null && (
        <div className="space-y-6">
          <Notice tone={up ? "ok" : "warn"}>
            {up ? "Confidential intents: all checks passing" : "Some checks are failing"} · checked{" "}
            {utcTime(health.lastRun)}
          </Notice>
          <Card>
            <p className="eyebrow mb-2">NEAR Intents, live every hour</p>
            {all.map((c) => (
              <Row
                key={c.id}
                mono={false}
                k={
                  <span>
                    <span className={c.ok ? "text-shield-light" : "text-bad"}>
                      {c.ok ? "●" : "○"}
                    </span>{" "}
                    {c.label}
                  </span>
                }
                v={
                  <span title={c.detail} className="font-mono whitespace-nowrap">
                    {pct(c.uptime)} · {String(c.ms)} ms
                  </span>
                }
              />
            ))}
          </Card>
          {health.recent && health.recent.length > 0 && (
            <Card>
              <p className="eyebrow mb-3">Last {String(health.recent.length)} runs</p>
              <div className="flex flex-wrap gap-1" aria-label="Recent runs, newest first">
                {health.recent.map((r) => {
                  const ok = r.checks.every((c) => c.ok);
                  return (
                    <span
                      key={r.at}
                      title={utcTime(r.at)}
                      className={`h-5 w-2 rounded-sm ${ok ? "bg-shield-light" : "bg-bad"}`}
                    />
                  );
                })}
              </div>
              <p className="mt-3 text-xs text-faint">
                Raw results:{" "}
                <a className="underline" href="/api/near/health">
                  /api/near/health
                </a>
              </p>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
