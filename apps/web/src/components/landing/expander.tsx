"use client";

import { useState, type ReactNode } from "react";

/** Penumbra-style section: a big title with a "+" that opens the detail. */
export function Expander({
  index,
  title,
  tone,
  summary,
  children,
}: {
  index: string;
  title: ReactNode;
  tone: "shield" | "public";
  summary: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-line">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="group grid w-full grid-cols-[3rem_1fr_auto] items-start gap-4 py-10 text-left sm:grid-cols-[5rem_1fr_auto]"
      >
        <span className="eyebrow pt-3">{index}</span>
        <span>
          <span className="block font-display text-3xl font-medium tracking-[-0.03em] uppercase sm:text-5xl">
            {title}
          </span>
          <span className="mt-3 block max-w-2xl text-lg text-dim">{summary}</span>
        </span>
        <span
          className={`mt-2 grid size-12 place-items-center rounded-full border text-2xl transition-transform duration-500 ${
            tone === "shield"
              ? "border-shield/60 text-shield-light"
              : "border-public/70 text-public-light"
          } ${open ? "rotate-45" : "group-hover:rotate-90"}`}
        >
          +
        </span>
      </button>
      <div
        className={`grid transition-[grid-template-rows] duration-500 ease-[cubic-bezier(0.2,0.7,0.1,1)] ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden">
          <div className="pb-12 sm:pl-[6rem]">{children}</div>
        </div>
      </div>
    </div>
  );
}
