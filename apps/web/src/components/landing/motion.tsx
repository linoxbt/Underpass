"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Resolves its children from blur to sharp the first time they scroll into view. */
export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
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
      className={`reveal ${className ?? ""}`}
      style={{ transitionDelay: `${String(delay)}ms` }}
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
