import { getAddress, isAddress, zeroAddress } from "viem";

/**
 * Who a private exit may pay. The exit is only private if the recipient has no public tie to
 * the deposit, so addresses that do are refused, and the user's own connected wallet is
 * flagged: exiting there is allowed but ties the note to that wallet.
 */
export type ExitRecipientCheck = { ok: true; warning?: string } | { ok: false; reason: string };

export function checkExitRecipient(
  input: string,
  known: {
    /** One-time BSC addresses from this browser's transfers; they deposited or forwarded. */
    oneTimeAddresses: readonly string[];
    /** The wallet that unlocks the vault, if connected. */
    owner?: string | undefined;
    /** Contracts the exit must never pay: the pool's own entrypoint, for one. */
    contracts?: readonly string[];
  },
): ExitRecipientCheck {
  if (!/^0x[0-9a-fA-F]{40}$/.test(input)) return { ok: false, reason: "Not a BSC address." };
  // Mixed case carries an EIP-55 checksum; a typo in it must not pay an unowned address.
  if (!isAddress(input, { strict: true })) {
    return { ok: false, reason: "The address checksum is wrong. Check it for a typo." };
  }
  const to = getAddress(input);
  if (to === zeroAddress) return { ok: false, reason: "That is the zero address." };
  const same = (a: string) => isAddress(a, { strict: false }) && getAddress(a) === to;
  if (known.oneTimeAddresses.some(same)) {
    return {
      ok: false,
      reason:
        "That is one of this browser's one-time addresses. It is public that it paid into the " +
        "pool, so exiting there links the deposit and the withdrawal.",
    };
  }
  if ((known.contracts ?? []).some(same)) {
    return { ok: false, reason: "That is a Privacy Pools contract, not a wallet." };
  }
  if (known.owner && same(known.owner)) {
    return {
      ok: true,
      warning: "This is your connected wallet. A fresh address keeps the exit unlinked from it.",
    };
  }
  return { ok: true };
}

/** Bytecode of an EOA that delegated to a contract (EIP-7702); it can still receive BNB. */
export function isDelegatedEoaCode(code: string | undefined): boolean {
  return typeof code === "string" && /^0xef0100[0-9a-f]{40}$/i.test(code);
}
