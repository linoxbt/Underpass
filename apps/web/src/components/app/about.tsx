"use client";

import { useEffect, useId, useRef, useState } from "react";

/** What each page and card is for: a sentence or two, shown only when someone asks. */
export const ABOUT = {
  keep: "Move BNB or USDT you were paid into your own shielded Zcash. It waits in a shared pool with other people's deposits first, so the chain does not show which one paid you.",
  bringBack:
    "Turn shielded ZEC back into BNB. It lands in the pool; from there you withdraw it to any BNB address.",
  spend:
    "Pay people on BNB Chain from your shielded ZEC, in USDT or BNB. The payment they get does not name your Zcash wallet.",
  activity:
    "Every transfer on this device: how much, where it is now, and whether it needs you to do something.",
  withdraw:
    "Your money waiting in the pool. Send it to any BNB address. The more deposits come after yours, the harder it is to match.",
  trace:
    "See Underpass the way a stranger does. Enter a BNB wallet and a Zcash payout, and it looks for a link between them in public data. No wallet needed.",
  transaction: "One public transaction from a real Underpass run, with a link to its explorer.",
  settings:
    "The network and services this app uses. Connect a wallet for notifications, your vault and its backup.",
  transfer:
    "Where this money is now, step by step. Each step that reached a chain links to its transaction.",
  payLink:
    "Someone asked you to pay them. You pay in ZEC and they receive BNB. The payment they get does not name your Zcash wallet.",
  kept: "Kept is your shielded ZEC. On the way is money still moving. Pool counts everyone's BNB deposits, and Wait is how long a new one takes to blend in.",
  amount: "How much to move, and which wallet it leaves from.",
  check: "The amount, the fee and the address, before your wallet asks you to approve.",
  dashboard:
    "Everything of yours in one place: what is in your wallet, on its way, in the pool and kept, with the transfers that need you first.",
  wallet: "The BNB and USDT in the wallet you connected. Anyone can see these.",
  way: "Money still moving: paid in, and not yet in the pool or in your Zcash wallet.",
  inPool: "BNB you brought back. It waits in the shared pool until you withdraw it.",
  shielded: "The shielded ZEC in the Zcash wallet you connect.",
  pool: "The shared pool your deposits hide in. Wait is how long a new deposit takes to blend in, and the bars are everyone's BNB deposits by day.",
  recent: "Your latest transfers. Pick one to see its steps.",
  pay: "One line per person: their BNB address and the amount. Fast pays everyone at once. Private pays each at a random time, so the payments are harder to match.",
  cost: "The ZEC this takes at the live rate, with every fee included.",
  pocket:
    "A private balance on NEAR. Fill it ahead of time and payments leave from it at once, with no Zcash transfer to wait for.",
  notifications: "A browser alert when a transfer is ready for you.",
  vault:
    "Your transfers and their one-time keys, encrypted on this device. Back it up: on a new device, the file and this wallet bring them back.",
  network: "Which BNB Chain and Zcash networks this app is on.",
  services: "The outside services a transfer goes through.",
} as const;

export type AboutKey = keyof typeof ABOUT;

/** The one line under a page's, card's or section's name. The button beside the name says more. */
export const LINES = {
  keep: "Move what you earned into shielded Zcash.",
  bringBack: "Turn shielded ZEC back into BNB.",
  spend: "Pay up to 30 people on BNB Chain from shielded ZEC.",
  activity: "Every transfer, and where it is now.",
  withdraw: "Send your money from the pool to any BNB address.",
  trace: "Look for a link between two wallets, as a stranger would.",
  transaction: "One public transaction from a real transfer.",
  settings: "Your vault, alerts and the network this app uses.",
  transfer: "Where this money is now, step by step.",
  payLink: "Pay in ZEC. They receive BNB.",
  dashboard: "What you hold, what is moving and what needs you.",
  amount: "How much to move.",
  check: "Look it over before you approve.",
  recent: "Your latest transfers.",
  pool: "Everyone's deposits, day by day.",
  pay: "Each person gets the exact amount you enter.",
  cost: "What you pay, fees included.",
  pocket: "ZEC set aside, so payments leave in seconds.",
  notifications: "Hear when a transfer is ready.",
  vault: "Your transfers and keys, encrypted on this device.",
  network: "The chains this app runs on.",
  services: "Who a transfer passes through.",
  replay: "Watch a real transfer cross, step by step.",
  timing: "How often leaving early gives you away.",
  privacy: "What a transfer hides, and what stays public.",
  status: "Whether each service is up right now.",
} as const;

/** The line for a name that has one. */
export const lineFor = (key: string | undefined): string | undefined =>
  key && key in LINES ? LINES[key as keyof typeof LINES] : undefined;

/**
 * A small button that slides out what the thing beside it is for: on hover with a mouse, on a
 * tap or a key press otherwise. It floats, so opening it never moves the page.
 */
export function About({ of, name }: { of: AboutKey; name: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    // Slide it back inside the window when the button sits near the right edge.
    const el = panel.current;
    if (el) {
      el.style.marginLeft = "0px";
      const over = el.getBoundingClientRect().right - (document.documentElement.clientWidth - 12);
      if (over > 0) el.style.marginLeft = `${String(-over)}px`;
    }
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <span
      ref={ref}
      className="relative inline-flex"
      onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
    >
      <button
        type="button"
        aria-label={`About ${name}`}
        aria-expanded={open}
        aria-controls={id}
        // A mouse has already opened it by hovering, so its click must not close it again.
        onClick={(e) =>
          setOpen((o) => (e.nativeEvent as PointerEvent).pointerType === "mouse" || !o)
        }
        className={`relative grid size-6 place-items-center rounded-full border font-mono text-[11px] leading-none font-medium transition after:absolute after:-inset-2.5 ${open ? "border-fg bg-ink text-on-ink" : "border-line-strong bg-raised text-dim hover:border-fg hover:text-fg"}`}
      >
        <span aria-hidden>i</span>
      </button>
      {open && (
        <span ref={panel} id={id} className="absolute top-full left-0 z-30 block pt-2">
          <span className="block w-[min(20rem,calc(100vw-2rem))] animate-slide-open rounded-2xl border border-line bg-raised p-4 text-left font-sans text-[13px] leading-relaxed font-normal tracking-normal text-dim normal-case shadow-float">
            {ABOUT[of]}
          </span>
        </span>
      )}
    </span>
  );
}
