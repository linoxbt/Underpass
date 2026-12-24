import type { Metadata } from "next";
import Link from "next/link";
import { FindWhoPaid } from "@/components/landing/find-who-paid";
import { Replay } from "@/components/landing/replay";
import { Logo } from "@/components/logo";
import { FILL } from "@/lib/replay";
import deposit from "../../../../../evidence/chain/bridge-out/1-deposit.json";

// Dates from the records themselves, so the page can't drift from the evidence.
const date = (iso: string, year = false) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(year ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });

export const metadata: Metadata = {
  title: "Find who paid",
  description:
    "Watch a real payment from shielded Zcash reach three people on BNB Chain, then try to find who paid. No wallet needed.",
};

/** A recorded payment and a challenge. No wallet, and no wallet code, on this page. */
export default function ReplayPage() {
  return (
    <div className="lp relative min-h-dvh overflow-x-clip">
      <header className="mx-auto flex h-[5.5rem] max-w-5xl items-center justify-between px-5 sm:px-8">
        <Link prefetch={false} href="/" aria-label="Underpass home">
          <Logo size={34} />
        </Link>
        <nav aria-label="Main" className="flex items-center gap-2.5">
          <Link
            prefetch={false}
            href="/"
            className="rounded-full px-4 py-3 text-[0.95rem] font-medium hover:bg-ink/5"
          >
            Home
          </Link>
          <Link prefetch={false} href="/app/keep" className="lp-pill py-3 text-[0.95rem]">
            Launch app
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-5 pt-10 pb-28 sm:px-8">
        <p className="lp-label">A real payment, replayed. Nothing is sent.</p>
        <h1 className="lp-h mt-5 text-[clamp(3rem,7vw,6rem)]">
          Three people got paid. Find who paid.
        </h1>
        <p className="mt-6 max-w-2xl text-[1.1rem] leading-relaxed">
          On {date(FILL.time, true)} one approval in NoirWallet paid three people on BNB Chain. Each
          step shows what the payer did, then what anyone can see. The three are the owner&apos;s
          own test accounts; no one else has used Underpass yet.
        </p>

        <Replay />
        <FindWhoPaid />

        <div className="mt-14 flex flex-wrap items-center gap-3">
          <Link prefetch={false} href="/app/send" className="lp-pill">
            Spend
          </Link>
          <Link prefetch={false} href="/app/trace" className="lp-pill-line">
            Trace the {date(deposit.time)} deposit instead
          </Link>
        </div>
      </main>
    </div>
  );
}
