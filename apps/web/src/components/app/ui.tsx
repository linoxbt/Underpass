"use client";

import { About, lineFor, type AboutKey } from "@/components/app/about";
import type { KeyboardEvent, ReactNode } from "react";
import { plainError } from "@/lib/errors";

/** A section of a page that holds several, with an anchor for links. */
export function SectionHead({
  id,
  title,
  aside,
}: {
  id: string;
  title: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <header
      id={id}
      className="mt-16 mb-6 flex scroll-mt-24 flex-wrap items-end justify-between gap-4 border-b border-line pb-5"
    >
      <div className="min-w-0">
        <h2 className="h-section">{title}</h2>
        {lineFor(id) && <p className="mt-2 text-[15px] text-dim">{lineFor(id)}</p>}
      </div>
      {aside && <div>{aside}</div>}
    </header>
  );
}

/** An app page's title, and its controls beside it. */
/** A page's name, a button that slides out what the page is for, and its own actions. */
export function PageHead({
  title,
  about,
  aside,
}: {
  title: ReactNode;
  about?: AboutKey;
  aside?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="h-display min-w-0 text-4xl sm:text-[44px]">
            <span>{title}</span>
          </h1>
          {about && <About of={about} name={typeof title === "string" ? title : "this page"} />}
        </div>
        {lineFor(about) && (
          <p className="mt-2 text-[15px] text-dim sm:text-[16px]">{lineFor(about)}</p>
        )}
      </div>
      {aside}
    </header>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={`card p-5 sm:p-6 ${className ?? ""}`}>{children}</section>;
}

export function CardTitle({
  children,
  about,
  aside,
}: {
  children: ReactNode;
  about?: AboutKey;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-5 flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[15px] font-semibold tracking-tight">{children}</h2>
          {about && (
            <About of={about} name={typeof children === "string" ? children : "this card"} />
          )}
        </div>
        {lineFor(about) && <p className="mt-0.5 text-[13px] text-dim">{lineFor(about)}</p>}
      </div>
      {aside}
    </div>
  );
}

/** Figures side by side in one card, divided by hairlines; two by two on a phone. */
export function StatStrip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className="card grid grid-cols-2 lg:grid-cols-4 [&>div]:border-line [&>div]:p-5 max-lg:[&>div:nth-child(-n+2)]:border-b max-lg:[&>div:nth-child(even)]:border-l sm:[&>div]:p-6 lg:[&>div+div]:border-l"
    >
      {children}
    </section>
  );
}

/** A small label over a card's content, with its explainer. */
export function Eyebrow({
  children,
  about,
  className = "",
}: {
  children: string;
  about: AboutKey;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="flex items-center gap-2">
        <p className="eyebrow">{children}</p>
        <About of={about} name={children} />
      </div>
      {lineFor(about) && <p className="mt-0.5 text-[13px] text-dim">{lineFor(about)}</p>}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  about,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  about?: AboutKey;
}) {
  return (
    <div className="min-w-0">
      {about ? (
        <Eyebrow about={about}>{label}</Eyebrow>
      ) : (
        <p className="eyebrow flex min-h-6 items-center">{label}</p>
      )}
      <p className="num mt-1 text-2xl font-medium tracking-tight">{value}</p>
      {sub && <p className="mt-1 text-xs text-faint">{sub}</p>}
    </div>
  );
}

export function Row({ k, v, mono = true }: { k: ReactNode; v: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-b border-line py-3 last:border-0">
      <span className="text-sm text-dim">{k}</span>
      <span className={`min-w-0 text-right text-sm break-words ${mono ? "num" : ""}`}>{v}</span>
    </div>
  );
}

export type Tone = "ok" | "warn" | "bad" | "accent" | "muted";
const BADGE: Record<Tone, [string, string]> = {
  ok: ["bg-ok-wash text-ok", "bg-ok"],
  warn: ["bg-warn-wash text-warn", "bg-warn"],
  bad: ["bg-bad-wash text-bad", "bg-bad"],
  accent: ["bg-accent-wash text-accent-ink", "bg-accent"],
  muted: ["bg-soft text-dim", "bg-faint"],
};

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  const [box, dot] = BADGE[tone];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${box}`}
    >
      <span aria-hidden className={`size-1.5 rounded-full ${dot}`} />
      {children}
    </span>
  );
}

export function Notice({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "warn" | "bad" | "ok";
  children: ReactNode;
}) {
  const c = {
    warn: "border-accent-line bg-accent-wash text-accent-ink",
    bad: "border-bad/20 bg-bad-wash text-bad",
    ok: "border-ok/20 bg-ok-wash text-ok",
    neutral: "border-line bg-soft text-dim",
  }[tone];
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${c}`}>{children}</div>
  );
}

/** An error as a plain sentence, the raw text behind "Details", and an optional retry. */
export function ErrorNotice({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry?: (() => void) | undefined;
}) {
  const { text, detail } = plainError(error);
  return (
    <Notice tone="bad">
      <p>{text}</p>
      {detail && (
        <details className="mt-1.5">
          <summary className="cursor-pointer text-xs text-bad/80 hover:text-bad">Details</summary>
          <pre className="mt-1.5 max-h-40 overflow-auto font-mono text-[0.68rem] break-all whitespace-pre-wrap text-bad/80">
            {detail}
          </pre>
        </details>
      )}
      {onRetry && (
        <button
          type="button"
          className="mt-2 text-xs font-medium underline underline-offset-4"
          onClick={onRetry}
        >
          Retry
        </button>
      )}
    </Notice>
  );
}

export function ExtLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="link">
      {children}
    </a>
  );
}

/**
 * Arrow keys move the choice in a radio group (`role="radiogroup"`), as for native radio
 * buttons: the next enabled option is focused and chosen.
 */
export function onRadioKeys(e: KeyboardEvent<HTMLElement>) {
  const step =
    e.key === "ArrowRight" || e.key === "ArrowDown"
      ? 1
      : e.key === "ArrowLeft" || e.key === "ArrowUp"
        ? -1
        : 0;
  if (!step) return;
  const radios = [
    ...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'),
  ];
  if (!radios.length) return;
  e.preventDefault();
  const at = radios.findIndex((r) => r === document.activeElement);
  const next = radios[(at + step + radios.length) % radios.length];
  next?.focus();
  next?.click();
}
