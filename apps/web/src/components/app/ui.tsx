"use client";

import type { ReactNode } from "react";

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
