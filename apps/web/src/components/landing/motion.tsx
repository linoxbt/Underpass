"use client";

import Lenis from "lenis";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * How a block arrives the first time it scrolls into view:
 * - rise: lifts 40px and fades in.
 * - head: a section's heading lines rise out of their masks; everything after them lifts in a beat later.
 * - card: one of a row of cards, rising from far below.
 * - left / right: an outer card sliding in toward the middle.
 */
export type RevealVariant = "rise" | "head" | "card" | "left" | "right";

/*
 * One observer for every block that arrives on scroll. Blocks that come into view together
 * arrive one after another, 80 ms apart, as metamask.io's do.
 */
let observer: IntersectionObserver | null = null;
const waiting = new Map<Element, (stagger: number) => void>();
function sharedObserver() {
  observer ??= new IntersectionObserver(
    (entries) => {
      let n = 0;
      for (const e of entries) {
        const show = e.isIntersecting ? waiting.get(e.target) : undefined;
        if (!show) continue;
        waiting.delete(e.target);
        observer?.unobserve(e.target);
        show(n++ * 80);
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  return observer;
}

/**
 * For an element that arrives once it scrolls into view: a ref to put on it, and false until
 * then, after which the delay in ms it arrives with, so blocks shown together arrive in turn.
 */
export function useReveal<T extends Element>() {
  const ref = useRef<T>(null);
  const [shown, setShown] = useState<false | number>(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = sharedObserver();
    waiting.set(el, setShown);
    o.observe(el);
    return () => {
      waiting.delete(el);
      o.unobserve(el);
    };
  }, []);
  return [ref, shown] as const;
}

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
  const [ref, shown] = useReveal<HTMLDivElement>();
  return (
    <div
      ref={ref}
      data-v={variant}
      className={`reveal ${shown === false ? "" : "is-in"} ${className ?? ""}`}
      style={{ ["--d" as string]: `${String(delay || (shown === false ? 0 : shown))}ms` }}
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
export function SmoothScroll({ paused = false }: { paused?: boolean }) {
  const lenis = useRef<Lenis | null>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const l = new Lenis({
      autoRaf: true,
      lerp: 0.09,
      anchors: { offset: -88 },
      // Lists and panels that scroll on their own keep their own scrolling.
      allowNestedScroll: true,
      prevent: (node) => node.closest('dialog, [role="dialog"], [data-lenis-prevent]') !== null,
    });
    lenis.current = l;
    return () => {
      l.destroy();
      lenis.current = null;
    };
  }, []);
  // A menu or wallet chooser over the page holds it still.
  useEffect(() => {
    if (paused) lenis.current?.stop();
    else lenis.current?.start();
  }, [paused]);
  return null;
}
