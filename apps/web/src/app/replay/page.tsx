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
      <div className="lp-grain" aria-hidden />
      <header className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4">
        <Link prefetch={false} href="/" aria-label="Underpass home">
          <Logo />
        </Link>
        <nav aria-label="Main" className="flex items-center gap-5 text-[0.82rem]">
          <Link prefetch={false} href="/" className="text-white/70 hover:text-white">
            Home
          </Link>
          <Link prefetch={false} href="/app/keep" className="font-medium hover:text-white/70">
            Launch app
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-4xl px-5 pt-10 pb-28">
        <p className="lp-label">A real payment, replayed. Nothing is sent.</p>
        <h1 className="lp-h mt-5 text-4xl sm:text-5xl">Three people got paid. Find who paid.</h1>
        <p className="lp-sub mt-4 max-w-xl text-[0.95rem] leading-relaxed">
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
          <Link
            prefetch={false}
            href="/app/trace"
            className="px-3 text-[0.82rem] text-white/60 underline-offset-4 hover:text-white hover:underline"
          >
            Trace the {date(deposit.time)} deposit instead
          </Link>
        </div>
      </main>
    </div>
  );
}
