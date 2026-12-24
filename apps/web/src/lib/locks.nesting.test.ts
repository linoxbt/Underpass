import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A transfer's lock is a Web Lock, which is not re-entrant: a flow function that takes the lock
 * itself and is then called from inside a caller that already holds it waits forever. Node has
 * no `navigator.locks`, so no flow test can catch that at run time. This test reads the source
 * instead: every exported flow function that takes the lock must not be called inside `run(`
 * or `withTransferLock(` in the pages and components.
 */
const SRC = join(__dirname, "..");
const read = (p: string) => readFileSync(p, "utf8");

function files(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) files(p, out);
    else if (/\.tsx?$/.test(e.name) && !e.name.includes(".test.")) out.push(p);
  }
  return out;
}

function selfLocking(): string[] {
  const names: string[] = [];
  for (const f of files(join(SRC, "lib/flows"))) {
    const src = read(f);
    for (const chunk of src.split(/^export /m)) {
      const name = /^async function (\w+)\(/.exec(chunk)?.[1];
      // The body opens with the lock: `): Promise<…> {` then `return withTransferLock(`.
      if (name && /^[^{]*\{\s*return withTransferLock\(/.test(chunk.slice(chunk.indexOf(")")))) {
        names.push(name);
      }
    }
  }
  return names;
}

describe("transfer locks", () => {
  const locked = selfLocking();

  it("finds the flow functions that take the lock themselves", () => {
    expect(locked).toContain("cancelPayLink");
    expect(locked).toContain("closePocket");
  });

  it("never calls one of them while already holding the lock", () => {
    const bad: string[] = [];
    for (const f of [...files(join(SRC, "app")), ...files(join(SRC, "components"))]) {
      const src = read(f);
      for (const name of locked) {
        const nested = new RegExp(
          `(\\brun|withTransferLock)\\(\\s*(\\w+,\\s*)?\\(\\)\\s*=>\\s*${name}\\(`,
        );
        if (nested.test(src)) bad.push(`${f.replace(SRC, "src")}: ${name}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
