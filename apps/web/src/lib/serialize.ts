/** JSON that survives bigints, for values kept in the vault. */
export function toJson(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) =>
    typeof v === "bigint" ? { $bigint: v.toString() } : v,
  );
}

export function fromJson<T>(text: string): T {
  return JSON.parse(text, (_k, v: unknown) => {
    if (v && typeof v === "object" && "$bigint" in v) {
      return BigInt((v as { $bigint: string }).$bigint);
    }
    return v;
  }) as T;
}
