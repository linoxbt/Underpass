import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Page not found" };

/** Any address the site doesn't have: say so, and offer the two places most people want. */
export default function NotFound() {
  return (
    <div className="lp relative min-h-dvh overflow-x-clip">
      <header className="mx-auto flex h-[5.5rem] max-w-5xl items-center px-5 sm:px-8">
        <Link prefetch={false} href="/" aria-label="Underpass home">
          <Logo size={34} />
        </Link>
      </header>
      <main className="mx-auto max-w-5xl px-5 pt-16 pb-28 sm:px-8">
        <p className="lp-label">Not found</p>
        <h1 className="lp-h mt-5 text-[clamp(3.4rem,9vw,8rem)]">There&apos;s no page here.</h1>
        <p className="mt-6 max-w-md text-[1.1rem] leading-relaxed">
          The link may be old or mistyped. Nothing was sent, and nothing about your wallet is on
          this page.
        </p>
        <div className="mt-10 flex flex-wrap items-center gap-3">
          <Link prefetch={false} href="/" className="lp-pill">
            Home
          </Link>
          <Link prefetch={false} href="/app/keep" className="lp-pill-line">
            Launch app
          </Link>
        </div>
      </main>
    </div>
  );
}
