import type { GroupPayee, GroupRest, GroupToken } from "./group";
import type { Direction, TransferId } from "./bridge";
import type { Network } from "./network";
import type { SplitPart } from "./split";

/** One part of a split release: when it may go and its share of what is left, in basis points. */
export type PayoutPart = { at: number; shareBps: number };

/** A part of a split release that has been paid. */
export type PaidPart = {
  /** The part's 1Click payout deposit address (public on the NEAR Intents explorer). */
  depositAddress: string;
  /** ZEC (zatoshi) 1Click quoted for the part. */
  amountOut: string;
  /** The Zcash transaction that paid it, when 1Click reports one. */
  zcashTx?: string;
};

/**
 * Every step a transfer can be in. The two directions share the pool steps (deposit, ASP
 * review, ragequit) and differ in where value enters and leaves.
 *
 * Bridge out: deposit BNB into the pool, wait for ASP approval and the anonymity gate, then
 * a relayer withdraws to a one-time BSC address, which forwards the BNB to a 1Click deposit
 * address, and 1Click pays shielded ZEC (optionally after a hold on NEAR's private shard).
 * Bridge in: send ZEC to a 1Click deposit address, 1Click pays BNB to a one-time BSC
 * address, which deposits it into the pool under its own one-time pool account. A private
 * exit later withdraws that note through the relayer to an address the user names.
 * Bridge in by pay link: the same, except someone else pays the ZEC. The receiver makes a
 * link naming the one-time address and the BNB it should get; the payer quotes and pays it
 * from their own Zcash wallet, and the receiver's device deposits the BNB once it arrives.
 */
export const OUT_STEPS = [
  "draft",
  "depositing",
  "awaiting_asp",
  "gated",
  // Split withdrawal: the note leaves in parts, each its own transfer (see split.ts).
  "splitting",
  "quoting",
  "withdrawing",
  "swapping",
  "holding",
  "paying_out",
  "delivered",
  // Every part of a split withdrawal has left the pool; each part tracks its own payout.
  "split",
  // The user stopped the bridge and withdrew the BNB privately to a wallet they named.
  "exiting",
  "withdrawn",
  "rejected",
  "ragequitting",
  "exited",
  "refunded",
  "swept",
  "failed",
] as const;
export type OutStep = (typeof OUT_STEPS)[number];

export const IN_STEPS = [
  "draft",
  // Pay link: waiting for the payer's ZEC to arrive as BNB on the one-time address.
  "requested",
  "funding",
  "swapping",
  "holding",
  "paying_out",
  // Pay a group: the ZEC waits in a private-shard account and pays each person from there.
  "paying_group",
  // A Pocket: the ZEC stays in a private-shard account, spent a part at a time when the user
  // chooses, into the pool, to a person on BNB Chain, or back to Zcash.
  "pocket",
  "received",
  "depositing",
  "awaiting_asp",
  "in_pool",
  "exiting",
  "withdrawn",
  "paid",
  "rejected",
  "ragequitting",
  "exited",
  "refunded",
  "swept",
  // A pay link the receiver cancelled before it was paid. BNB sent to it anyway can be swept.
  "cancelled",
  "failed",
] as const;
export type InStep = (typeof IN_STEPS)[number];

export type OutEvent =
  | "deposit_sent"
  | "deposit_confirmed"
  | "asp_approved"
  | "asp_rejected"
  | "gate_passed"
  | "split_started"
  | "split_finished"
  | "quote_accepted"
  | "quote_expired"
  | "withdraw_confirmed"
  | "withdraw_failed"
  | "swap_succeeded"
  | "swap_to_hold"
  | "swap_refunded"
  | "payout_sent"
  | "payout_succeeded"
  | "payout_part_paid"
  | "payout_refunded"
  | "exit_sent"
  | "exit_confirmed"
  | "exit_failed"
  | "ragequit_sent"
  | "ragequit_confirmed"
  | "swept"
  | "fail"
  | "retry";

export type InEvent =
  | "link_created"
  | "link_cancelled"
  | "group_funded"
  | "pocket_funded"
  | "group_paid"
  | "payment_received"
  | "quote_accepted"
  | "quote_expired"
  | "zec_sent"
  | "swap_succeeded"
  | "swap_to_hold"
  | "swap_refunded"
  | "payout_sent"
  | "payout_succeeded"
  | "payout_refunded"
  | "deposit_sent"
  | "deposit_confirmed"
  | "asp_approved"
  | "asp_rejected"
  | "exit_sent"
  | "exit_confirmed"
  | "exit_failed"
  | "ragequit_sent"
  | "ragequit_confirmed"
  | "swept"
  | "fail"
  | "retry";

type Table<S extends string, E extends string> = Partial<Record<S, Partial<Record<E, S>>>>;

const OUT: Table<OutStep, OutEvent> = {
  draft: { deposit_sent: "depositing" },
  depositing: { deposit_confirmed: "awaiting_asp" },
  // The depositor can always take a note back publicly (ragequit), approved or not, without
  // waiting out the review or the gate.
  awaiting_asp: { asp_approved: "gated", asp_rejected: "rejected", ragequit_sent: "ragequitting" },
  // The ASP can withdraw an approval while the note waits for the gate. The user can also
  // stop the bridge: a private withdrawal to a wallet they name (exit), or a ragequit.
  gated: {
    gate_passed: "quoting",
    split_started: "splitting",
    asp_rejected: "rejected",
    exit_sent: "exiting",
    ragequit_sent: "ragequitting",
  },
  // The parts go one by one; the user can still take what is left to a wallet of theirs, or
  // back publicly (a ragequit of the rest), for example after the ASP withdraws its approval.
  splitting: { split_finished: "split", exit_sent: "exiting", ragequit_sent: "ragequitting" },
  exiting: { exit_confirmed: "withdrawn", exit_failed: "gated" },
  quoting: { quote_accepted: "withdrawing", quote_expired: "gated" },
  withdrawing: { withdraw_confirmed: "swapping", withdraw_failed: "gated" },
  swapping: { swap_succeeded: "delivered", swap_to_hold: "holding", swap_refunded: "refunded" },
  holding: { payout_sent: "paying_out" },
  // A split release: a part landed and more are planned, so the rest waits for the next one.
  paying_out: {
    payout_succeeded: "delivered",
    payout_part_paid: "holding",
    payout_refunded: "holding",
  },
  rejected: { ragequit_sent: "ragequitting" },
  ragequitting: { ragequit_confirmed: "exited" },
  // 1Click refunds bridge out to the one-time address; the user sweeps it out.
  refunded: { swept: "swept" },
  // A failure can leave BNB on the one-time address (a late withdrawal, a reverted forward,
  // a failed swap); the user can always sweep it out from there.
  failed: { swept: "swept" },
};

const IN: Table<InStep, InEvent> = {
  draft: { quote_accepted: "funding", link_created: "requested" },
  // The payer's quote and payment happen on their device; this side only sees the BNB land.
  requested: { payment_received: "received", link_cancelled: "cancelled" },
  funding: { zec_sent: "swapping", quote_expired: "draft" },
  // With the hold, the ZEC waits in a private-shard account; a signed intent later swaps it
  // to BNB on the one-time address. A refunded release lands back in the account.
  swapping: {
    swap_succeeded: "received",
    swap_to_hold: "holding",
    group_funded: "paying_group",
    pocket_funded: "pocket",
    swap_refunded: "refunded",
  },
  holding: { payout_sent: "paying_out" },
  paying_out: { payout_succeeded: "received", payout_refunded: "holding" },
  // Each person is paid by a signed intent from the private account; the facts track who.
  paying_group: { group_paid: "paid" },
  // Spends are added to the facts while it stays here; emptying it back to Zcash ends it.
  pocket: { group_paid: "paid" },
  received: { deposit_sent: "depositing" },
  depositing: { deposit_confirmed: "awaiting_asp" },
  awaiting_asp: {
    asp_approved: "in_pool",
    asp_rejected: "rejected",
    ragequit_sent: "ragequitting",
  },
  in_pool: { exit_sent: "exiting", asp_rejected: "rejected", ragequit_sent: "ragequitting" },
  exiting: { exit_confirmed: "withdrawn", exit_failed: "in_pool" },
  rejected: { ragequit_sent: "ragequitting" },
  ragequitting: { ragequit_confirmed: "exited" },
  // A bridge-in ragequit can only return BNB to the one-time address; the user sweeps it out.
  exited: { swept: "swept" },
  cancelled: { swept: "swept" },
  failed: { swept: "swept" },
};

/**
 * Steps where the transfer is over. `refunded` (out) and `exited` (in) are final for the
 * bridge but leave BNB on the one-time address until the user sweeps it. A bridge-in note
 * `in_pool` is not over (it still has to exit), but nothing moves it on its own either.
 */
export const OUT_TERMINAL: readonly OutStep[] = [
  "delivered",
  "split",
  "withdrawn",
  "exited",
  "refunded",
  "swept",
];
export const IN_TERMINAL: readonly InStep[] = [
  "withdrawn",
  "paid",
  "exited",
  "refunded",
  "swept",
  "cancelled",
];

/** Steps that wait for the user, not for the background runner. */
export const WAITS_FOR_USER: readonly (OutStep | InStep)[] = [
  "draft",
  "rejected",
  "in_pool",
  "failed",
];

/**
 * Steps that only read: waiting for the ASP's review and for the anonymity gate. An error
 * there (a node that has pruned old logs, an ASP timeout) moves nothing, so it is retried
 * in place instead of failing the transfer.
 */
export const READ_ONLY_STEPS: readonly (OutStep | InStep)[] = ["awaiting_asp", "gated"];

/**
 * Whether a failed transfer can be resumed without asking the user: it failed in a step that
 * only reads, so trying it again can't send anything twice. Covers transfers that failed
 * there before such errors were retried in place.
 */
export function canAutoRetry(t: Transfer): boolean {
  return (
    t.step === "failed" &&
    t.resumeStep !== undefined &&
    READ_ONLY_STEPS.includes(t.resumeStep) &&
    !t.facts.sweepTx
  );
}

/**
 * Whether BNB may sit on the transfer's one-time address for the user to sweep out: after a
 * refund or a ragequit, and after any failure once the one-time address exists (a withdrawal
 * that landed late, a reverted forward, a failed swap or pool deposit). The sweep itself
 * checks the balance.
 */
export function needsSweep(t: Transfer): boolean {
  // A failure while ZEC is held on NEAR's private shard leaves only gas on the one-time
  // address; recovering that would end the transfer and lose track of the held ZEC.
  if (t.step === "failed") {
    return (
      Boolean(t.facts.oneTimeBscAddress) &&
      // A bridge in that reached the pool has a note there: sweeping would end the transfer
      // and lose track of it. Its one-time address keeps only gas for a later ragequit.
      // A deposit that reverted made no note, so its BNB can be recovered.
      !(
        t.direction === "in" &&
        (t.facts.noteCommitment || (t.facts.depositTx && !t.facts.depositReverted))
      ) &&
      t.resumeStep !== "holding" &&
      t.resumeStep !== "paying_out" &&
      t.resumeStep !== "paying_group" &&
      t.resumeStep !== "pocket" &&
      // A bridge out that failed before its swap may still have its note in the pool, with a
      // withdrawal or a take-back to come. Sweeping ends the transfer for good, so it is only
      // offered once the note is known to be spent (its withdrawal to the one-time address
      // landed); until then Try again settles it.
      !(
        t.direction === "out" &&
        t.resumeStep !== "swapping" &&
        !t.facts.withdrawTx &&
        !t.facts.noteSpent
      ) &&
      // The forward went out and 1Click may still pay or refund: sweeping would end the
      // transfer and nobody would watch for that refund. Retrying tracks it; a refund then
      // offers the sweep.
      // Unless 1Click said the swap FAILED: then it is not paying out, and its refund lands
      // on the one-time address for the user to sweep.
      !(
        t.direction === "out" &&
        t.resumeStep === "swapping" &&
        t.facts.forwardTx &&
        !t.facts.oneClickFailed
      )
    );
  }
  return t.direction === "out"
    ? t.step === "refunded"
    : t.step === "exited" || t.step === "cancelled";
}

/**
 * What a transfer needs from the user, for lists and badges:
 * - `action`: it waits for the user (a failure, a rejection, a note to withdraw, funds to
 *   sweep off the one-time address);
 * - `moving`: it moves on its own;
 * - `done`: nothing is left to do.
 * A bridge-in note `in_pool` set to deliver itself is `moving`, not done.
 */
export type Attention = "action" | "moving" | "done";

export function attention(t: Transfer): Attention {
  if (t.step === "failed" || t.step === "rejected" || t.step === "draft") return "action";
  if (needsSweep(t)) return "action";
  if (t.step === "in_pool") return t.facts.deliverTo ? "moving" : "action";
  if (isTerminal(t)) return "done";
  return "moving";
}

/** Hashes, addresses and amounts gathered along the way. Amounts are base-unit strings. */
export type TransferFacts = {
  /** Pay a group: each person, in order, and how far their payment has got. */
  group?: GroupPayee[];
  /** Pay a group: what they are paid in. */
  groupToken?: GroupToken;
  /** Pay a group: leave a random time between people, so the payments don't go out as a batch. */
  groupSpread?: boolean;
  /** Pay a group, spread out: epoch ms before which the next person isn't paid. */
  groupNextAt?: number;
  /** The confidentiality 1Click's status reports for the main swap's quote. */
  swapConfidentiality?: string;
  /** Pay a group: the payer's shielded address, where ZEC left over goes back. */
  groupRestTo?: string;
  /** A Pocket: the ZEC stays in the private account until the user spends it. */
  pocket?: boolean;
  /** Set when the user empties the Pocket: what is left goes back to `groupRestTo`. */
  pocketClosing?: boolean;
  /** Pay a group: the leftover ZEC's return, once everyone is paid. */
  groupRest?: GroupRest;
  /**
   * ZEC left in the private account when a group or Pocket ended: too little to send back
   * economically, or a return that kept being refunded. The one-time key recovers it.
   */
  groupLeft?: string;
  /** How many times 1Click refunded the leftover return; the next quote carries it on. */
  groupRestAttempts?: number;
  /** Epoch ms the leftover's return was first quoted below its floor; it waits from then. */
  groupRestFloorSince?: number;
  /** Extra BNB moved off a bridge in's one-time address after its deposit (see sweepExtra). */
  extraSweepTx?: string;
  amountIn?: string;
  amountOut?: string;
  poolLabel?: string;
  noteCommitment?: string;
  depositTx?: string;
  /** The pool deposit was mined and reverted: no note exists, and its BNB is still on the one-time address. */
  depositReverted?: boolean;
  withdrawTx?: string;
  ragequitTx?: string;
  oneClickDepositAddress?: string;
  oneClickDeadline?: string;
  zcashRecipient?: string;
  zcashTx?: string;
  /** Bridge in made as a pay link: someone else pays the ZEC through the link. */
  payLink?: boolean;
  /** A held bridge in: the BNB agreed at the start, which every release's floor is taken from. */
  agreedOut?: string;
  /** A pay link a Pocket made to pay itself into the pool: the id of that Pocket. */
  pocketOf?: string;
  /** Bridge in: epoch ms the wallet was asked to pay, saved first so a reload can't pay twice. */
  fundingRequestedAt?: number;
  /** 1Click saw less ZEC than quoted; it refunds that after the deadline. */
  incompleteDeposit?: boolean;
  oneTimeBscAddress?: string;
  laterDepositsAtSpend?: number;
  /** How old the note's deposit was, in seconds, when it was spent. */
  ageAtSpendSeconds?: number;
  /**
   * Bridge out: the wei the relayed withdrawal pays the one-time address. A different balance
   * there means another withdrawal landed, so the forward is quoted again for what is there.
   */
  withdrawAmount?: string;
  /** Bridge out: the one-time address's transfer into the 1Click deposit address. */
  forwardTx?: string;
  /** The same transfer, signed and saved before broadcast so a reload can send it again. */
  forwardRawTx?: string;
  /**
   * Forwards signed earlier and replaced by a new signature, as "hash|depositAddress". A node
   * can still mine one after another node dropped it; the one that landed names the address
   * whose 1Click status counts.
   */
  priorForwards?: string[];
  /**
   * Bridge out: the note was found spent while the transfer still waited to withdraw it, so
   * whatever it paid is on the one-time address and the pool holds nothing of it.
   */
  noteSpent?: boolean;
  /** Epoch ms a take-back (ragequit) was handed to the wallet; set before it is sent. */
  ragequitStartedAt?: number;
  /** The note that take-back spends: the deposit's own, or the rest of a split. */
  ragequitNote?: string;
  /** Moving BNB left on the one-time address after a refund or a ragequit. */
  sweepTx?: string;
  sweepRawTx?: string;
  sweepRecipient?: string;
  /** Bridge in: the relayed withdrawal that takes the note out to the user's chosen address. */
  exitTx?: string;
  exitRecipient?: string;
  /** Epoch ms an exit was handed to the relayer; set before relaying so a reload can tell. */
  exitStartedAt?: number;
  /** Epoch ms the exit was seen done (the note spent), even if its hash was lost to a reload. */
  exitedAt?: number;
  /** The relayer's fee on the withdrawal, in wei. */
  relayerFee?: string;
  /**
   * Token a private exit pays out in. Unset means BNB; "USDT" swaps the note through the
   * relayer's swap contract in the same transaction, so the recipient gets USDT.
   */
  exitToken?: "BNB" | "USDT";
  /** With a USDT exit: the least USDT the swap may pay, in its smallest unit. */
  exitMinOut?: string;
  /** Note value in wei, so the UI can show it without opening the pool. */
  noteValue?: string;
  /**
   * Bridge out paid in USDT: the deposit is USDT wrapped as ppUSDT (Privacy Pools' yield
   * share), the note is in shares, and `amountIn` is the USDT the one-time address forwards.
   * Unset means BNB.
   */
  payToken?: "USDT";
  /** Bridge out in USDT: the USDT the user put in, in its smallest unit (18 decimals). */
  usdtIn?: string;
  /** Bridge out with the hold: the user asked for it when starting the transfer. */
  holdRequested?: boolean;
  /**
   * Bridge out: the user chose to go as soon as the ASP approves, without waiting for the
   * anonymity gate. The withdrawal hides among fewer deposits; the receipt says so.
   */
  fastMode?: boolean;
  /**
   * Seconds to wait after the anonymity gate opens before the note is spent, drawn at random
   * when the transfer starts so the withdrawal's time can't be computed from public data.
   */
  releaseDelaySeconds?: number;
  /**
   * Bridge in: a BNB Chain address the note goes to on its own, through a private exit,
   * once the anonymity gate opens (or the ASP approves, in fast mode).
   */
  deliverTo?: string;
  /** Bridge in with `deliverTo`: deliver as USDT (a relayed swap) instead of BNB. */
  deliverToken?: "USDT";
  /** The Confidential Intents account the swap pays into (the one-time key's address). */
  holdAccount?: string;
  /** ZEC in zatoshis that reached the account; what the payout spends. */
  holdAmount?: string;
  /** Epoch ms after which the payout may start. */
  payoutAt?: number;
  /**
   * Epoch ms the current release first became due. A refunded release moves `payoutAt` on but
   * not this, so the wait for a better rate counts from the first try.
   */
  holdSince?: number;
  /** The amount the latest payout quote promised, saved with its deposit address. */
  payoutQuotedOut?: string;
  /** The payout quote's deposit address, the signed intent's hash, and attempts so far. */
  payoutDepositAddress?: string;
  payoutIntentHash?: string;
  payoutAttempts?: number;
  /** When the latest payout was quoted, before its intent went to 1Click. */
  payoutQuotedAt?: number;
  /** That quote's deadline: an intent signed for it can still land until then. */
  payoutQuoteDeadline?: string;
  /**
   * Bridge out, split release: the parts still to pay, the current one first. Unset when the
   * hold pays out in one go.
   */
  payoutParts?: PayoutPart[];
  /** Split release: the parts already paid, in order, with their public references. */
  payoutsDone?: PaidPart[];
  /** Bridge out: the least ZEC the user accepts, in zatoshi per 1 BNB (see rate.ts). */
  /** 1Click reported the swap FAILED: no payout will come, and any refund is sweepable. */
  oneClickFailed?: boolean;
  minZecPerBnb?: string;
  /** A live quote below that floor, waiting for the user's OK: zatoshi out and wei in. */
  lowQuoteOut?: string;
  lowQuoteIn?: string;
  /**
   * Bridge out: the user stopped waiting for a quote. The note waits at the gate, nothing is
   * withdrawn, until they take it back, withdraw it to a wallet, or ask for a quote again.
   */
  quoteStopped?: boolean;
  /**
   * Bridge out, split withdrawal (the parent): how many parts, and the shielded addresses they
   * go to. `zcashRecipient` is the first of them.
   */
  splitParts?: number;
  splitRecipients?: string[];
  /** The parts still to send, the next one first; planned when the gate opens. */
  splitPlan?: SplitPart[];
  /** The part transfers made so far, in order. */
  splitChildren?: string[];
  /** The note the next part spends: the change of the part before. Unset until a part left. */
  splitNote?: string;
  /** A part of a split withdrawal: its parent transfer, its number from 1, and of how many. */
  splitOf?: string;
  splitIndex?: number;
  splitCount?: number;
  /** A part: the wei it withdraws. Unset for the last part, which takes the whole note. */
  splitAmount?: string;
  /** A finished split: the wei left in the pool, too little for a part. */
  splitRest?: string;
  /** That rest, taken back to the depositing wallet: when it was sent, and its transaction. */
  splitRestStartedAt?: number;
  splitRestTx?: string;
  /**
   * Bridge in: 1Click refunds into the one-time key's own private-shard account, not to the
   * payer's Zcash address, so the refund names nothing the payer uses again.
   */
  refundToAccount?: boolean;
  /** 1Click refunded the payment into that account; Underpass brings it in from there. */
  refundedToAccount?: boolean;
  /**
   * A group payment waiting because it now costs more than planned: which one, and the cost
   * the user can accept.
   */
  groupCostNow?: { index: number; amountIn: string };
};

export type HistoryEntry<S extends string> = { step: S; at: number; event: string; note?: string };

type TransferOf<D extends Direction, S extends string> = {
  id: TransferId;
  direction: D;
  network: Network;
  createdAt: number;
  updatedAt: number;
  step: S;
  /** The step to return to on `retry`; set when a transfer fails. */
  resumeStep?: S;
  error?: string;
  facts: TransferFacts;
  history: HistoryEntry<S>[];
};

export type OutTransfer = TransferOf<"out", OutStep>;
export type InTransfer = TransferOf<"in", InStep>;
export type Transfer = OutTransfer | InTransfer;

export class InvalidTransition extends Error {
  constructor(direction: Direction, step: string, event: string) {
    super(`Bridge ${direction}: no transition from "${step}" on "${event}"`);
    this.name = "InvalidTransition";
  }
}

export function isTerminal(t: Transfer): boolean {
  return t.direction === "out" ? OUT_TERMINAL.includes(t.step) : IN_TERMINAL.includes(t.step);
}

export function nextStep(direction: "out", step: OutStep, event: OutEvent): OutStep;
export function nextStep(direction: "in", step: InStep, event: InEvent): InStep;
export function nextStep(direction: Direction, step: string, event: string): string {
  const table = (direction === "out" ? OUT : IN) as Record<string, Record<string, string>>;
  const next = table[step]?.[event];
  if (!next) throw new InvalidTransition(direction, step, event);
  return next;
}

export function createTransfer<D extends Direction>(
  direction: D,
  network: Network,
  id: TransferId,
  now: number,
  facts: TransferFacts = {},
): D extends "out" ? OutTransfer : InTransfer {
  return {
    id,
    direction,
    network,
    createdAt: now,
    updatedAt: now,
    step: "draft",
    facts,
    history: [{ step: "draft", at: now, event: "created" }],
  } as D extends "out" ? OutTransfer : InTransfer;
}

/**
 * The user's "Try again" on a failed transfer. A held payout that hit its attempt limit gets
 * a fresh set of attempts, in either direction, since the user asked for it; otherwise it
 * would fail again straight away and the held funds would have no way forward.
 */
export function retryTransfer<T extends Transfer>(t: T, now = Date.now()): T {
  // A recovery from the one-time address is on its way: going on would spend the same money.
  if (t.facts.sweepTx) {
    throw new Error("A recovery from the one-time address was sent. Check it before trying again.");
  }
  const next = applyEvent<Transfer>(t, "retry", now) as T;
  if ((next.step === "paying_group" || next.step === "pocket") && next.facts.group) {
    const group = next.facts.group.map((p) => {
      const fresh = { ...p };
      delete fresh.attempts;
      return fresh;
    });
    const facts = { ...next.facts, group };
    // The leftover's return counts its refunds too; without a fresh count it fails again.
    delete facts.groupRestAttempts;
    if (facts.groupRest) {
      const rest = { ...facts.groupRest };
      delete rest.attempts;
      facts.groupRest = rest;
    }
    return { ...next, facts };
  }
  if (next.step !== "holding" && next.step !== "paying_out") return next;
  const facts = { ...next.facts };
  delete facts.payoutAttempts;
  return { ...next, facts };
}

/**
 * Applies one event and returns a new transfer; the input is never mutated. `fail` works
 * from any non-terminal step and remembers where to resume; `retry` goes back there.
 */
export function applyEvent<T extends Transfer>(
  transfer: T,
  event: [T] extends [OutTransfer]
    ? OutEvent
    : [T] extends [InTransfer]
      ? InEvent
      : Extract<OutEvent, InEvent>,
  now: number,
  update: {
    facts?: TransferFacts;
    /** Facts to remove, such as a low quote the user has since dealt with. */
    unset?: readonly (keyof TransferFacts)[];
    note?: string;
    error?: string;
  } = {},
): T {
  const e = event as string;
  let step: string;
  let resumeStep = transfer.resumeStep as string | undefined;
  let error = transfer.error;
  if (e === "fail") {
    if (isTerminal(transfer) || transfer.step === "failed") {
      throw new InvalidTransition(transfer.direction, transfer.step, e);
    }
    resumeStep = transfer.step;
    step = "failed";
    error = update.error ?? "Unknown error";
  } else if (e === "retry") {
    if (transfer.step !== "failed" || !resumeStep) {
      throw new InvalidTransition(transfer.direction, transfer.step, e);
    }
    step = resumeStep;
    resumeStep = undefined;
    error = undefined;
  } else {
    step =
      transfer.direction === "out"
        ? nextStep("out", transfer.step, e as OutEvent)
        : nextStep("in", transfer.step, e as InEvent);
  }
  const entry: Record<string, unknown> = { step, at: now, event: e };
  if (update.note) entry.note = update.note;
  const unset = new Set<string>(update.unset ?? []);
  const facts = Object.fromEntries(
    Object.entries(mergeFacts(transfer.facts, update.facts)).filter(([k]) => !unset.has(k)),
  ) as TransferFacts;
  // A transfer that ends (a failed one swept out, say) keeps no error or step to resume.
  const terminal = (transfer.direction === "out" ? OUT_TERMINAL : IN_TERMINAL) as readonly string[];
  if (terminal.includes(step)) {
    resumeStep = undefined;
    error = undefined;
  }
  const next: Record<string, unknown> = {
    ...transfer,
    step,
    updatedAt: now,
    facts,
    history: [...transfer.history, entry],
  };
  if (resumeStep === undefined) delete next.resumeStep;
  else next.resumeStep = resumeStep;
  if (error === undefined) delete next.error;
  else next.error = error;
  return next as T;
}

/** Adds `update` to `facts`; a key set to `undefined` in the update keeps the stored value. */
function mergeFacts(facts: TransferFacts, update: TransferFacts | undefined): TransferFacts {
  // Values are typed as present, but JSON from storage or a spread can still carry undefined.
  const entries: [string, unknown][] = Object.entries(update ?? {});
  const merged: Record<string, unknown> = { ...facts };
  for (const [k, v] of entries) if (v !== undefined) merged[k] = v;
  return merged;
}

/** Plain-language label for a step, for the tracker and receipt. */
export const STEP_LABELS: Record<OutStep | InStep, string> = {
  draft: "Not started",
  depositing: "Depositing into the pool",
  awaiting_asp: "Waiting for the pool check",
  gated: "Waiting for more deposits",
  splitting: "Sending in parts",
  split: "Sent in parts",
  quoting: "Getting a swap quote",
  withdrawing: "Relayer withdrawing",
  swapping: "Swapping through NEAR Intents",
  holding: "Held on the private shard",
  paying_out: "Releasing from the private shard",
  paying_group: "Paying people from the private shard",
  pocket: "In your Pocket on NEAR's private shard",
  paid: "Paid",
  delivered: "Delivered",
  funding: "Waiting for your ZEC",
  requested: "Waiting for payment",
  received: "BNB received",
  in_pool: "In the pool",
  exiting: "Relayer withdrawing",
  withdrawn: "Withdrawn",
  rejected: "Declined by the pool check",
  ragequitting: "Exiting the pool",
  exited: "Exited the pool",
  refunded: "Refunded",
  swept: "Recovered from the one-time address",
  cancelled: "Pay link cancelled",
  failed: "Needs attention",
};
