"use client";

import type { ReactNode } from "react";

export function PageHead({
  eyebrow,
  title,
  lead,
  tone,
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  tone?: "shield" | "public";
}) {
  return (
    <header className="mb-10 max-w-3xl animate-reveal">
      <p className="eyebrow flex items-center gap-2">
        {tone && (
          <span
            className={`size-1.5 rounded-full ${tone === "shield" ? "bg-shield-light" : "bg-public-light"}`}
          />
        )}
        {eyebrow}
      </p>
      <h1 className="mt-3 font-display text-4xl font-medium tracking-[-0.035em] sm:text-5xl">
        {title}
      </h1>
      {lead && <p className="mt-4 text-lg leading-relaxed text-dim">{lead}</p>}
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
