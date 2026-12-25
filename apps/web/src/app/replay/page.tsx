import type { Metadata } from "next";
import Link from "next/link";
import { FindWhoPaid } from "@/components/landing/find-who-paid";
import { Replay } from "@/components/landing/replay";
import { Footer } from "@/components/site/footer";
import { Header } from "@/components/site/header";

export const metadata: Metadata = {
  title: "Find who paid",
  description: "Three payouts on BNB Chain from shielded Zcash. Find who paid.",
};

/** A recorded payment and a challenge. No wallet, and no wallet code, on this page. */
export default function ReplayPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-base">
      <Header />
      <main className="mx-auto w-full max-w-5xl flex-1 animate-rise px-5 pt-14 pb-24">
        <h1 className="h-display text-[42px] sm:text-[60px]">Find who paid.</h1>
        <Replay />
        <FindWhoPaid />
        <div className="mt-14 flex flex-wrap items-center gap-2">
          <Link prefetch={false} href="/app/send" className="btn btn-primary">
            Spend
          </Link>
          <Link prefetch={false} href="/app/trace" className="btn btn-ghost">
            Trace
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
