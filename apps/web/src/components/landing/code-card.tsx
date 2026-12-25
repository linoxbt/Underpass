"use client";

import { useState } from "react";

function useCopy() {
  const [copied, setCopied] = useState(false);
  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };
  return [copied, copy] as const;
}

/** A line with its verdicts, strings and numbers coloured. */
function Line({ text }: { text: string }) {
  const parts = text.split(/("[^"]*"|\bPASS\b|\bSKIP\b|\b\d[\d.]*\b)/g);
  return (
    <>
      {parts.map((p, i) => (
        <span
          key={i}
          className={
            p === "PASS"
              ? "text-[#4ADE80]"
              : p.startsWith('"')
                ? "text-[#FFB45C]"
                : /^\d/.test(p)
                  ? "text-[#9CDCFE]"
                  : ""
          }
        >
          {p}
        </span>
      ))}
    </>
  );
}

/** The last recorded `pnpm verify` and the claim it checks, both straight from the repo. */
export function CodeCard({
  tabs,
  source,
}: {
  tabs: readonly { name: string; code: string; file: string; result: string }[];
  source: string;
}) {
  const [at, setAt] = useState(0);
  const [copied, copy] = useCopy();
  const tab = tabs[at];
  if (!tab) return null;
  return (
    <div className="on-night w-full min-w-0 overflow-hidden rounded-2xl border border-black/80 bg-night text-white shadow-float">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <div className="flex rounded-full bg-white/5 p-1">
          {tabs.map((t, i) => (
            <button
              key={t.name}
              type="button"
              aria-pressed={i === at}
              onClick={() => setAt(i)}
              className={`rounded-full px-3 py-1 text-xs transition ${i === at ? "bg-white text-night" : "text-white/60 hover:text-white"}`}
            >
              {t.name}
            </button>
          ))}
        </div>
        <span className="num flex items-center gap-1.5 text-[10px] text-white/60">
          <span aria-hidden className="size-1.5 rounded-full bg-accent" /> BNB CHAIN · 56
        </span>
      </div>
      <pre className="overflow-x-auto py-4 font-mono text-[12.5px] leading-[1.7]" tabIndex={0}>
        {tab.code.split("\n").map((l, i) => (
          <div key={i} className="flex">
            <span aria-hidden className="w-10 shrink-0 pr-4 text-right text-white/30 select-none">
              {i + 1}
            </span>
            <span className="pr-4 whitespace-pre text-white/85">
              <Line text={l} />
            </span>
          </div>
        ))}
      </pre>
      <div className="flex items-center justify-end gap-2 border-t border-white/10 px-3 py-2.5 text-xs">
        <button
          type="button"
          onClick={() => copy(tab.code)}
          className="rounded-full bg-white/5 px-3 py-1 text-white/70 hover:text-white"
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <a
          href={`${source}/${tab.file}`}
          target="_blank"
          rel="noreferrer"
          className="rounded-full bg-white/5 px-3 py-1 text-white/70 hover:text-white"
        >
          GitHub ↗
        </a>
      </div>
      <div className="border-t border-white/10 bg-black/40 px-4 py-3">
        <p className="num mb-2 text-[10px] text-white/60">{tab.file}</p>
        <p className="num text-[12px] text-white/80">{tab.result}</p>
      </div>
    </div>
  );
}

export function CopyChip({ text }: { text: string }) {
  const [copied, copy] = useCopy();
  return (
    <button
      type="button"
      onClick={() => copy(text)}
      className="group flex w-full max-w-md min-w-0 items-center justify-between gap-3 rounded-xl border border-line bg-raised px-4 py-3 text-left font-mono text-[12px] shadow-card sm:text-[13px]"
    >
      <span className="min-w-0 truncate">
        <span className="text-faint">$ </span>
        {text}
      </span>
      <span className="shrink-0 text-xs text-faint group-hover:text-fg">
        {copied ? "copied" : "copy"}
      </span>
    </button>
  );
}
