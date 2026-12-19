"use client";

import { useEffect, useState } from "react";
import { onProving } from "./prover";

/** True while a zero-knowledge proof is being generated in the proving worker. */
export function useProving(): boolean {
  const [running, setRunning] = useState(0);
  useEffect(() => onProving(setRunning), []);
  return running > 0;
}

/** Seconds since the current proof started, ticking each second; null when none runs. */
export function useProvingSeconds(): number | null {
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  useEffect(
    () =>
      onProving((n) => {
        const t = Date.now();
        setSince((s) => (n > 0 ? (s ?? t) : null));
        setNow(t);
      }),
    [],
  );
  useEffect(() => {
    if (since === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [since]);
  return since === null ? null : Math.max(0, Math.round((now - since) / 1000));
}
