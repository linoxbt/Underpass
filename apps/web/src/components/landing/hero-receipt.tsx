"use client";

import { useEffect, useRef, type ReactNode } from "react";

export type ReceiptStep = {
  label: string;
  sub: string;
  value: string;
  url: string;
};

/**
 * The hero: the slab with the real Dec 18–22 receipt on it, drawn like a phone screen. It
 * leans a few degrees toward the pointer, and holds still for anyone who prefers no motion.
 */
export function HeroReceipt({
  from,
  amount,
  arrived,
  days,
  steps,
}: {
  from: string;
  amount: string;
  arrived: string;
  days: string;
  steps: ReceiptStep[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(pointer: fine)").matches) return;
    // The card eases toward where the pointer points, so it drifts rather than snaps, and
    // settles back flat when the pointer leaves the window.
    let frame = 0;
    let goal = { x: 0, y: 0 };
    const now = { x: 0, y: 0 };
    const step = () => {
      now.x += (goal.x - now.x) * 0.08;
      now.y += (goal.y - now.y) * 0.08;
      el.style.setProperty("--ry", `${now.x.toFixed(3)}deg`);
      el.style.setProperty("--rx", `${now.y.toFixed(3)}deg`);
      frame =
        Math.abs(goal.x - now.x) + Math.abs(goal.y - now.y) > 0.005
          ? requestAnimationFrame(step)
          : 0;
    };
    const aim = (x: number, y: number) => {
      goal = { x, y };
      if (!frame) frame = requestAnimationFrame(step);
    };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      aim(
        ((e.clientX - (r.left + r.width / 2)) / window.innerWidth) * 10,
        (-(e.clientY - (r.top + r.height / 2)) / window.innerHeight) * 8,
      );
    };
    const onLeave = () => aim(0, 0);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div className="relative mx-auto w-full max-w-[36rem] pt-6 pb-10 lg:pt-0">
      <div
        aria-hidden
        className="slab lp-slab-in absolute inset-y-0 right-0 left-[8%] rounded-[1.25rem]"
      />
      <div ref={ref} className="lp-tilt relative ml-auto w-[88%] max-w-[27rem] sm:mr-[6%]">
        <div className="lp-card-in rounded-[2.4rem] bg-ink p-5 text-white shadow-[0_50px_90px_-40px_rgb(61_6_95/0.9)] sm:p-6">
          <div className="flex items-center justify-between">
            <span className="rounded-full border border-white/15 px-3.5 py-1.5 font-mono text-[0.78rem]">
              {from}
            </span>
            <span className="rounded-full bg-lime px-3 py-1.5 text-[0.72rem] font-semibold text-moss">
              Mainnet
            </span>
          </div>
          <p className="mt-6 text-[0.8rem] text-white/60">Kept in Zcash, {days}</p>
          <p className="lp-h mt-1 text-[clamp(3rem,7vw,4.4rem)] tabular-nums">{amount}</p>
          <p className="mt-1 font-mono text-[0.9rem] text-lime">→ {arrived}</p>
          <ol className="mt-6 divide-y divide-white/10 border-t border-white/10">
            {steps.map((s, i) => (
              <li key={s.label} className="lp-in" style={{ ["--i" as string]: 5 + i }}>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex items-center gap-3 py-3 transition-[padding] duration-500 ease-[var(--ease-glide)] hover:pl-1"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 font-display text-[0.9rem] font-extrabold text-lilac transition-colors duration-300 group-hover:bg-lilac group-hover:text-ink">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.9rem] font-medium">{s.label}</span>
                    <span className="block truncate text-[0.72rem] text-white/55">{s.sub}</span>
                  </span>
                  <span className="font-mono text-[0.78rem] whitespace-nowrap underline decoration-white/30 underline-offset-[3px] group-hover:decoration-white">
                    {s.value}
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

/** The landing's menu: a round ink button that opens the site's pages over the page. */
export function LandingMenu({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        aria-label="Open menu"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="group grid size-12 shrink-0 place-items-center rounded-full bg-ink text-white transition-[background-color,transform] duration-500 ease-[var(--ease-spring)] hover:bg-plum active:scale-95"
      >
        {/* As on metamask.io, the two bars part a little under the pointer. */}
        <span
          className="flex w-5 flex-col gap-[5px] transition-[gap] duration-500 ease-[var(--ease-spring)] group-hover:gap-[8px]"
          aria-hidden
        >
          <span className="h-[2px] w-full rounded bg-current" />
          <span className="h-[2px] w-full rounded bg-current" />
        </span>
      </button>
      <dialog
        ref={dialog}
        aria-label="Menu"
        onClick={(e) => {
          // A click on a link, or outside the sheet, closes it.
          if (e.target === e.currentTarget || (e.target as HTMLElement).closest("a"))
            dialog.current?.close();
        }}
        className="lp-dark lp-sheet m-2 ml-auto h-[calc(100dvh-1rem)] max-h-none w-[min(30rem,calc(100vw-1rem))] rounded-[1.5rem] bg-ink p-0 text-white"
      >
        <div className="flex h-full flex-col p-5">
          <div className="flex justify-end">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => dialog.current?.close()}
              className="grid size-12 place-items-center rounded-full bg-white text-ink transition-colors hover:bg-lime"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                aria-hidden
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <nav aria-label="Site" className="mt-4 flex-1 overflow-y-auto">
            {children}
          </nav>
        </div>
      </dialog>
    </>
  );
}
