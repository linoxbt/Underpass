import { getAddress, isAddress } from "viem";
import type { Network } from "./network";

/**
 * A pay link: what a payer needs to pay a bridge in for someone else. It names the receiver's
 * one-time BNB Chain address and the BNB that address must receive (the pool deposit plus its
 * gas). Nothing else: no name, no wallet, no Zcash address. It travels in the URL fragment,
 * which browsers never send to a server.
 */
export type PayLink = { network: Network; to: `0x${string}`; wei: bigint };

export const PAY_LINK_VERSION = "1";

/** No link asks for more than this; a typo in a hand-edited link fails instead of paying it. */
export const PAY_LINK_MAX_WEI = 10n * 10n ** 18n;

export class PayLinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PayLinkError";
  }
}

/** The fragment for a link, without the leading "#". */
export function encodePayLink(link: PayLink): string {
  const p = new URLSearchParams({
    v: PAY_LINK_VERSION,
    net: link.network,
    to: getAddress(link.to),
    wei: link.wei.toString(),
  });
  return p.toString();
}

/**
 * Reads a fragment (with or without "#"). Throws a PayLinkError a payer can act on: a link for
 * the other network, a damaged address, an amount out of range.
 */
export function decodePayLink(fragment: string, minWei: bigint): PayLink {
  const p = new URLSearchParams(fragment.replace(/^#/, ""));
  if (p.get("v") !== PAY_LINK_VERSION) throw new PayLinkError("This isn't an Underpass pay link.");
  const net = p.get("net");
  if (net !== "mainnet" && net !== "testnet") throw new PayLinkError("The link names no network.");
  const to = p.get("to") ?? "";
  if (!isAddress(to, { strict: false })) throw new PayLinkError("The link's address is damaged.");
  // A mixed-case address carries a checksum; a link copied wrong fails it.
  if (to !== to.toLowerCase() && getAddress(to) !== to) {
    throw new PayLinkError("The link's address is damaged.");
  }
  const raw = p.get("wei") ?? "";
  if (!/^[1-9][0-9]{0,30}$/.test(raw)) throw new PayLinkError("The link's amount is damaged.");
  const wei = BigInt(raw);
  if (wei < minWei) throw new PayLinkError("The link asks for less than the pool takes.");
  if (wei > PAY_LINK_MAX_WEI) throw new PayLinkError("The link asks for more than 10 BNB.");
  return { network: net, to: getAddress(to), wei };
}
