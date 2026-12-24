"use client";

import Lenis from "lenis";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

/**
 * How a block arrives the first time it scrolls into view:
 * - rise: lifts 40px and fades in.
 * - head: a section's heading lines rise out of their masks; everything after them lifts in a beat later.
 * - card: one of a row of cards, rising from far below.
 * - left / right: an outer card sliding in toward the middle.
 */
export type RevealVariant = "rise" | "head" | "card" | "left" | "right";

export function Reveal({
  children,
  className,
  delay = 0,
  variant = "rise",
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  variant?: RevealVariant;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          el.classList.add("is-in");
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      data-v={variant}
      className={`reveal ${className ?? ""}`}
      style={{ ["--d" as string]: `${String(delay)}ms` }}
    >
      {children}
    </div>
  );
}

/** True once the page has scrolled past its top, for a header that settles as you go. */
export function useScrolled(offset = 8) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > offset);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [offset]);
  return scrolled;
}

/** A sticky header that is clear over the hero and turns frosted, with a hairline, on scroll. */
export function StickyHeader({ children }: { children: ReactNode }) {
  const scrolled = useScrolled();
  return (
    <header
      data-scrolled={scrolled || undefined}
      className="group/head sticky top-0 z-50 transition-[background-color,box-shadow] duration-500 ease-[var(--ease-glide)] data-[scrolled]:bg-paper/80 data-[scrolled]:shadow-[0_1px_0_var(--color-line)] data-[scrolled]:backdrop-blur-xl"
    >
      {children}
    </header>
  );
}

/**
 * Smooth scrolling for the landing: one wheel step glides to a stop instead of jumping. Off for
 * anyone who prefers reduced motion, and inside an open dialog, which scrolls natively.
 */
export function SmoothScroll() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({
      autoRaf: true,
      lerp: 0.09,
      anchors: { offset: -88 },
      prevent: (node) => node.closest("dialog") !== null,
    });
    return () => lenis.destroy();
  }, []);
  return null;
}

const NOTE_KEY = "underpass:note";
const noSubscribe = () => () => {};

/** A small note that slides up from the bottom corner after the page settles, until closed. */
export function UpdatesBar({ href, children }: { href: string; children: ReactNode }) {
  // Hidden in the static HTML; shown once the browser says this tab has not closed it.
  const closedBefore = useSyncExternalStore(
    noSubscribe,
    () => sessionStorage.getItem(NOTE_KEY) === "shut",
    () => true,
  );
  const [closed, setClosed] = useState(false);
  if (closedBefore || closed) return null;
  return (
    <aside className="lp-note fixed right-3 bottom-3 z-40 flex max-w-[calc(100vw-1.5rem)] items-center gap-1 rounded-full bg-raised py-1.5 pr-1.5 pl-5 text-[0.88rem] shadow-[0_18px_50px_-18px_rgb(10_10_10/0.35)] sm:right-5 sm:bottom-5">
      <Link prefetch={false} href={href} className="truncate py-1.5 font-medium hover:underline">
        {children}
      </Link>
      <button
        type="button"
        aria-label="Close note"
        onClick={() => {
          sessionStorage.setItem(NOTE_KEY, "shut");
          setClosed(true);
        }}
        className="grid size-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-ink/5 hover:text-ink"
      >
        <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
          <path
            d="M3.5 3.5l9 9m0-9l-9 9"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </aside>
  );
}
