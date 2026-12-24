"use client";

import { useEffect } from "react";

/**
 * Keeps the section a link pointed at (`/app/trace#status`) in view while the page above it
 * is still loading. The browser scrolls to the anchor once, then live results render above it
 * and push it down. This scrolls back each time the page grows, until the reader scrolls
 * themselves or a few seconds pass.
 */
export function useKeepHashInView(settleMs = 8_000): void {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id || typeof ResizeObserver === "undefined") return;
    let done = false;
    const stop = () => {
      done = true;
      observer.disconnect();
      for (const e of USER_SCROLL) window.removeEventListener(e, stop);
      window.clearTimeout(timer);
    };
    const observer = new ResizeObserver(() => {
      if (!done) document.getElementById(id)?.scrollIntoView({ block: "start" });
    });
    observer.observe(document.body);
    for (const e of USER_SCROLL) window.addEventListener(e, stop, { passive: true, once: true });
    const timer = window.setTimeout(stop, settleMs);
    return stop;
  }, [settleMs]);
}

const USER_SCROLL = ["wheel", "touchstart", "keydown", "mousedown"] as const;
