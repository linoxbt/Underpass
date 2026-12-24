import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Page not found" };

/** Any address the site doesn't have: say so, and offer the two places most people want. */
export default function NotFound() {
  return (
    <div className="lp relative min-h-dvh overflow-x-clip">
      <div className="lp-grain" aria-hidden />
      <header className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4">
        <Link prefetch={false} href="/" aria-label="Underpass home">
          <Logo />
        </Link>
      </header>
      <main className="mx-auto max-w-4xl px-5 pt-16 pb-28">
        <p className="lp-label">Not found</p>
        <h1 className="lp-h mt-5 text-4xl sm:text-5xl">There&apos;s no page here.</h1>
        <p className="lp-sub mt-4 max-w-md text-[0.95rem] leading-relaxed">
          The link may be old or mistyped. Nothing was sent, and nothing about your wallet is on
          this page.
        </p>
        <div className="mt-10 flex flex-wrap items-center gap-3">
          <Link prefetch={false} href="/" className="lp-pill">
            Home
          </Link>
          <Link
            prefetch={false}
            href="/app/keep"
            className="px-3 text-[0.82rem] text-white/70 underline-offset-4 hover:text-white hover:underline"
          >
            Launch app
          </Link>
        </div>
      </main>
    </div>
  );
}
