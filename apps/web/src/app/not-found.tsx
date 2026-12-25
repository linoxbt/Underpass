import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/site/footer";
import { Header } from "@/components/site/header";

export const metadata: Metadata = { title: "Page not found" };

/** Any address the site doesn't have: say so, and offer the two places most people want. */
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-base">
      <Header />
      <main className="mx-auto w-full max-w-[84rem] flex-1 px-5 pt-20 pb-28">
        <p className="num text-sm text-faint">404</p>
        <h1 className="h-display mt-3 text-[42px] sm:text-[68px]">Not found</h1>
        <div className="mt-8 flex flex-wrap items-center gap-2">
          <Link prefetch={false} href="/" className="btn btn-primary">
            Home
          </Link>
          <Link prefetch={false} href="/app/keep" className="btn btn-ghost">
            Open app
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
