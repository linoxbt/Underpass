import { attention, isTerminal, type Attention, type Transfer } from "@underpass/core";

/** The parts a split bridge out has made so far, in order. */
export function partsOf(parent: Transfer, all: readonly Transfer[]): Transfer[] {
  if (parent.direction !== "out" || !parent.facts.splitParts) return [];
  return all
    .filter((x) => x.facts.splitOf === parent.id)
    .sort((a, b) => (a.facts.splitIndex ?? 0) - (b.facts.splitIndex ?? 0));
}

/**
 * What a transfer needs from the user, counting its parts: a split waits for the user when a
 * part does, and is done only once every part is.
 */
export function groupAttention(t: Transfer, all: readonly Transfer[]): Attention {
  const own = attention(t);
  const parts = partsOf(t, all);
  if (parts.length === 0) return own;
  const each = parts.map(attention);
  if (own === "action" || each.includes("action")) return "action";
  if (own === "moving" || each.includes("moving")) return "moving";
  return "done";
}

/** How a split is doing: parts delivered, made so far, and planned. */
export function splitProgress(t: Transfer, all: readonly Transfer[]) {
  const parts = partsOf(t, all);
  const delivered = parts.filter((p) => p.step === "delivered").length;
  // A note too small for the plan goes whole in its last part, which then says so.
  const last = parts.at(-1);
  const planned =
    isTerminal(t) && last?.facts.splitCount ? last.facts.splitCount : (t.facts.splitParts ?? 0);
  return { parts, delivered, made: parts.length, planned };
}

/**
 * The transfers to list: everything but the parts of a split, which show under their parent,
 * except a part that waits for the user, so it can't be missed.
 */
export function listed(all: readonly Transfer[]): Transfer[] {
  return all.filter((t) => !t.facts.splitOf || attention(t) === "action");
}
