"use client";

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
    <header id={id} className="mt-14 mb-6 flex scroll-mt-24 items-end justify-between gap-4">
      <h2 className="font-display text-2xl font-medium tracking-[-0.02em]">{title}</h2>
      {aside}
    </header>
  );
}

/** App pages carry a title and nothing else; the landing page does the explaining. */
export function PageHead({ title, aside }: { title: ReactNode; aside?: ReactNode }) {
  return (
    <header className="mb-8 flex animate-reveal items-end justify-between gap-4">
      <h1 className="font-display text-3xl font-medium tracking-[-0.03em] sm:text-4xl">{title}</h1>
      {aside}
    </header>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={`glass rounded-2xl p-6 sm:p-7 ${className ?? ""}`}>{children}</section>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className="mt-2 font-display text-2xl tracking-tight">{value}</p>
      {sub && <p className="mt-1 text-sm text-dim">{sub}</p>}
    </div>
  );
}

export function Row({ k, v, mono = true }: { k: ReactNode; v: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-b border-line py-3 last:border-0">
      <span className="text-sm text-dim">{k}</span>
      <span className={`text-right text-sm ${mono ? "font-mono" : ""}`}>{v}</span>
    </div>
  );
}

export function Notice({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "warn" | "bad" | "ok";
  children: ReactNode;
}) {
  const c =
    tone === "warn"
      ? "border-ember/40 bg-ember-deep/60 text-ember-light"
      : tone === "bad"
        ? "border-bad/40 bg-bad/10 text-bad"
        : tone === "ok"
          ? "border-shield/50 bg-shield-deep/70 text-shield-light"
          : "border-line bg-fg/[0.03] text-dim";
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
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="underline decoration-line-strong underline-offset-4 hover:decoration-fg"
    >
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
