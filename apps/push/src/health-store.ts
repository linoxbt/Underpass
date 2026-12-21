import { getStore } from "@netlify/blobs";
import { appendRun, type HealthRun } from "./near-health";

/** The live-check history: public results only (pass or fail, timings, quoted amounts). */
const store = () => getStore({ name: "underpass-health", consistency: "strong" });
const KEY = "near/runs";

export async function loadRuns(): Promise<HealthRun[]> {
  const runs = (await store().get(KEY, { type: "json" })) as HealthRun[] | null;
  return Array.isArray(runs) ? runs : [];
}

export async function saveRun(run: HealthRun): Promise<void> {
  await store().setJSON(KEY, appendRun(await loadRuns(), run));
}
