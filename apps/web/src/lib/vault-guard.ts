import type { Vault } from "./vault";

/**
 * A vault that refuses writes once the session it was opened for has been locked. A step that
 * was already running when Lock was pressed may still be reading; it can no longer save, so
 * it stops as if the tab had closed there, which every flow already resumes from.
 */
export function guardVault(vault: Vault, live: () => boolean): Vault {
  const WRITES = new Set<PropertyKey>(["put", "delete", "restoreBackup"]);
  return new Proxy(vault, {
    get(target, prop) {
      const value: unknown = Reflect.get(target, prop, target);
      if (typeof value !== "function") return value;
      const fn = value as (...args: unknown[]) => unknown;
      if (!WRITES.has(prop)) return fn.bind(target);
      return (...args: unknown[]) => {
        // Every write is async, so the refusal is a rejected promise like any failed write.
        if (!live()) {
          return Promise.reject(
            new Error("Underpass was locked; this step stopped before saving."),
          );
        }
        return fn.apply(target, args);
      };
    },
  });
}
