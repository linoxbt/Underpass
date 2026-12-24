"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LogoMark, Wordmark } from "@/components/logo";
import { NetworkBadge } from "@/components/network-badge";
import { useZcashChooserOpen } from "@/lib/zcash";
import { WalletButtons } from "./wallets";

export const APP_PAGES = [
  { href: "/app/keep", label: "Keep" },
  { href: "/app/send", label: "Spend" },
  { href: "/app/activity", label: "Activity" },
  { href: "/app/exit", label: "Withdraw" },
  { href: "/app/trace", label: "Trace" },
  { href: "/app/settings", label: "Settings" },
] as const;

/** The docs are served from the same site, under /docs. */
export const DOCS_URL = "/docs/";

/** The inner app: a slim bar and a hamburger drawer with the pages, labels only. */
export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // The Zcash wallet chooser is a modal too: while it is open the page behind it is inert.
  const chooser = useZcashChooserOpen();
  const pathname = usePathname();
  const menuButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  // Focus goes back to the menu button when the drawer closes.
  useEffect(() => {
    if (wasOpen.current && !open) menuButton.current?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
        <div className="glow-shield absolute -top-40 -left-40 size-[38rem] opacity-60" />
        <div className="glow-public absolute -top-40 -right-40 size-[38rem] opacity-50" />
      </div>

      {/* While the drawer is open the page behind it is inert, so Tab stays inside the menu. */}
      <header
        inert={open || chooser}
        className="sticky top-0 z-30 border-b border-line bg-base/70 backdrop-blur-xl"
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <button
            ref={menuButton}
            type="button"
            aria-label="Open menu"
            aria-controls="app-drawer"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className="group grid size-10 place-items-center rounded-full border border-line hover:border-line-strong"
          >
            <span className="flex w-4 flex-col gap-[5px]">
              <span className="h-px w-full bg-fg transition-transform group-hover:translate-x-0.5" />
              <span className="h-px w-3/4 bg-fg" />
              <span className="h-px w-full bg-fg transition-transform group-hover:-translate-x-0.5" />
            </span>
          </button>
          <Link prefetch={false} href="/app/keep" className="flex items-center gap-2.5">
            <LogoMark size={28} />
            <Wordmark className="hidden sm:inline" />
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <NetworkBadge />
            <WalletButtons />
          </div>
        </div>
      </header>

      <Drawer open={open} onClose={() => setOpen(false)} pathname={pathname} />

      <main inert={open || chooser} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        {children}
      </main>
    </div>
  );
}

function Drawer({
  open,
  onClose,
  pathname,
}: {
  open: boolean;
  onClose: () => void;
  pathname: string;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) close.current?.focus();
  }, [open]);
  // `inert` takes the closed drawer's links out of the tab order and the accessibility tree.
  return (
    <div
      id="app-drawer"
      className={`fixed inset-0 z-50 ${open ? "" : "pointer-events-none"}`}
      inert={!open}
      role="dialog"
      aria-modal="true"
      aria-label="Menu"
    >
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-void/70 backdrop-blur-sm transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`}
      />
      <nav
        aria-label="App"
        className={`absolute inset-y-0 left-0 flex w-[min(24rem,90vw)] flex-col border-r border-line bg-raised transition-transform duration-500 ease-[cubic-bezier(0.2,0.7,0.1,1)] ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-line px-5">
          <span className="flex items-center gap-2.5">
            <LogoMark size={26} />
            <Wordmark />
          </span>
          <button
            ref={close}
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="grid size-9 place-items-center rounded-full border border-line text-dim hover:text-fg"
          >
            ✕
          </button>
        </div>
        <ul className="flex-1 overflow-y-auto px-3 py-4">
          {APP_PAGES.map((p, i) => {
            const active = pathname.startsWith(p.href);
            return (
              <li
                key={p.href}
                style={{ transitionDelay: open ? `${String(80 + i * 35)}ms` : "0ms" }}
                className={`transition-all duration-500 ${open ? "translate-x-0 opacity-100" : "-translate-x-3 opacity-0"}`}
              >
                <Link
                  prefetch={false}
                  href={p.href}
                  onClick={onClose}
                  aria-current={active ? "page" : undefined}
                  className={`group flex items-center justify-between rounded-xl px-4 py-3.5 font-display text-2xl tracking-tight transition-colors ${active ? "text-fg" : "text-dim hover:text-fg"}`}
                >
                  {p.label}
                  <span
                    className={`size-1.5 rounded-full bg-ember-light transition-opacity ${active ? "opacity-100" : "opacity-0 group-hover:opacity-60"}`}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="flex justify-between border-t border-line px-5 py-4 text-sm text-dim">
          <Link prefetch={false} href="/" onClick={onClose} className="hover:text-fg">
            ← Home
          </Link>
          <a href={DOCS_URL} className="hover:text-fg">
            Docs
          </a>
        </div>
      </nav>
    </div>
  );
}
