"use client";

import { useEffect, useRef, useState } from "react";
import { useMedia, useReducedMotion } from "./motion";

export type StoryStep = {
  title: string;
  note: string;
  /** What this move does, in a sentence. */
  text: string;
  head: string;
  tag: string;
  /** The figure the card leads with. */
  figure: { value: string; unit: string; caption: string; ok?: boolean };
  rows: { k: string; v: string; url?: string; tone?: "accent" | "ok" }[];
  link?: { label: string; url: string };
};

/**
 * The published run in four moves. On a wide screen the section pins and scrolling walks
 * through it; below that, the moves are chips above the card.
 */
export function Story({ steps }: { steps: readonly StoryStep[] }) {
  const ref = useRef<HTMLElement>(null);
  const pinned = useMedia("(min-width: 1024px) and (min-height: 640px)");
  const reduce = useReducedMotion();
  const [progress, setProgress] = useState(0);
  const [manual, setManual] = useState(0);

  useEffect(() => {
    if (!pinned) return;
    const onScroll = () => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      setProgress(Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - window.innerHeight))));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pinned]);

  const n = steps.length;
  const at = pinned ? Math.min(n - 1, Math.floor(progress * n * 0.999)) : manual;
  const go = (i: number) => {
    if (!pinned) return setManual(i);
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    window.scrollTo({
      top: r.top + window.scrollY + (r.height - window.innerHeight) * ((i + 0.5) / n),
      behavior: reduce ? "auto" : "smooth",
    });
  };
  const step = steps[at];

  return (
    <section
      ref={ref}
      id="how"
      className="relative scroll-mt-20 lg:[@media(min-height:640px)]:h-[360vh]"
    >
      <div className="py-16 lg:[@media(min-height:640px)]:sticky lg:[@media(min-height:640px)]:top-16 lg:[@media(min-height:640px)]:flex lg:[@media(min-height:640px)]:h-[calc(100vh-4rem)] lg:[@media(min-height:640px)]:items-center lg:[@media(min-height:640px)]:py-0">
        <div className="mx-auto w-full max-w-[84rem] px-5">
          <h2 className="h-section">
            One deposit. <span className="text-faint">Four moves.</span>
          </h2>
          <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-dim">
            This is a real run on mainnet, from a public BNB wallet to shielded Zcash. Open any step
            on its explorer.
          </p>
          <div className="mt-8 grid grid-cols-1 items-center gap-6 sm:mt-12 lg:[@media(max-height:780px)]:mt-6 lg:grid-cols-[1fr_1.05fr] lg:gap-12">
            <ol className="relative hidden lg:block">
              <span aria-hidden className="absolute top-6 bottom-6 left-[5px] w-px bg-line" />
              <span
                aria-hidden
                className="absolute top-6 left-[5px] w-px bg-accent transition-[height] duration-300"
                style={{ height: `calc((100% - 3rem) * ${String(pinned ? progress : at / n)})` }}
              />
              {steps.map((s, i) => (
                <li key={s.title}>
                  <button
                    type="button"
                    onClick={() => go(i)}
                    aria-current={i === at ? "step" : undefined}
                    className="relative flex w-full items-start gap-5 py-4 text-left [@media(max-height:780px)]:py-2.5"
                  >
                    <span
                      aria-hidden
                      className={`relative z-10 mt-2 size-[11px] shrink-0 rounded-full border-2 transition ${i <= at ? "border-accent bg-accent" : "border-line-strong bg-base"}`}
                    />
                    <span>
                      <span
                        className={`flex items-baseline gap-2 text-xl font-medium tracking-tight transition ${i === at ? "text-fg" : "text-faint"}`}
                      >
                        <span className="num text-xs">0{i + 1}</span>
                        {s.title}
                      </span>
                      <span className="mt-1 block text-sm text-dim">{s.note}</span>
                      {/* Only the current move is spelled out, so the list fits a short screen. */}
                      <span
                        className={`grid transition-[grid-template-rows,opacity] duration-300 ${i === at ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                      >
                        <span className="block max-w-md overflow-hidden text-[15px] leading-relaxed text-dim">
                          <span className="block pt-1.5">{s.text}</span>
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] lg:hidden">
              {steps.map((s, i) => (
                <button
                  key={s.title}
                  type="button"
                  onClick={() => go(i)}
                  aria-pressed={i === at}
                  className="chip shrink-0 gap-2"
                >
                  <span className="num text-[10px] opacity-70">0{i + 1}</span>
                  {s.title}
                </button>
              ))}
            </div>
            {step && <p className="text-[15px] leading-relaxed text-dim lg:hidden">{step.text}</p>}
            {step && <StepCard key={at} step={step} />}
          </div>
        </div>
      </div>
    </section>
  );
}

function StepCard({ step }: { step: StoryStep }) {
  const { figure } = step;
  return (
    <div className="mx-auto w-full max-w-[460px] rounded-[22px] border border-line bg-soft p-2">
      <div className="min-h-[340px] animate-rise rounded-2xl border border-line bg-raised p-4 shadow-card sm:min-h-[360px] sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <span className="text-sm font-medium">{step.head}</span>
          <span className="tag">{step.tag}</span>
        </div>
        <div className={`rounded-xl p-4 ${figure.ok ? "bg-ok-wash" : "bg-soft"}`}>
          <div className={`num text-4xl font-medium tracking-tight ${figure.ok ? "text-ok" : ""}`}>
            {figure.value}
            <span className="ml-1.5 text-sm text-dim">{figure.unit}</span>
          </div>
          <div className="mt-1 text-xs text-dim">{figure.caption}</div>
        </div>
        <dl className="mt-3 divide-y divide-line">
          {step.rows.map((r) => (
            <div key={r.k} className="flex items-center justify-between gap-4 py-2.5 text-sm">
              <dt className="text-dim">{r.k}</dt>
              <dd
                className={`num text-right ${r.tone === "ok" ? "text-ok" : r.tone === "accent" ? "text-accent-ink" : ""}`}
              >
                {r.url ? (
                  <a href={r.url} target="_blank" rel="noreferrer" className="link">
                    {r.v}
                  </a>
                ) : (
                  r.v
                )}
              </dd>
            </div>
          ))}
        </dl>
        {step.link && (
          <a
            href={step.link.url}
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary mt-3 w-full"
          >
            {step.link.label} ↗
          </a>
        )}
      </div>
    </div>
  );
}
