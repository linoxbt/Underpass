"use client";

import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";

/** A media query as state. False in the prerendered page. */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (l) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", l);
      return () => mq.removeEventListener("change", l);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** True when the visitor asked their system for less motion. */
export const useReducedMotion = () => useMedia("(prefers-reduced-motion: reduce)");

/** True while the element is on screen, or nearly: loops stop when nobody can see them. */
export function useInView(ref: RefObject<Element | null>, rootMargin = "80px") {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e?.isIntersecting ?? false), {
      rootMargin,
    });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, rootMargin]);
  return inView;
}

/** The font stack for text drawn on a canvas or in an SVG, matching `font-mono`. */
export const MONO = '"Geist Mono Variable", "Geist Mono", ui-monospace, monospace';
