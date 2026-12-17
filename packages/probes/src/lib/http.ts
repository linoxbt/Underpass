/** GET a JSON document with a timeout. Throws with the status and the start of the body. */
export async function getJson(url: string, timeoutMs = 20_000): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  const text = await response.text();
  if (!response.ok)
    throw new Error(`GET ${url} -> ${String(response.status)}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as unknown;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
