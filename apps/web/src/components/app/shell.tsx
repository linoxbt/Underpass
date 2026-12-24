"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SmoothScroll, useScrolled } from "@/components/landing/motion";
import { LogoMark, Wordmark } from "@/components/logo";
import { NetworkBadge } from "@/components/network-badge";
import { useZcashChooserOpen } from "@/lib/zcash";
import { ThemeSwitch } from "./theme-switch";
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
  const scrolled = useScrolled();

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
    <div className="app-root relative isolate min-h-dvh overflow-x-clip bg-base text-fg">
      {/* While the drawer is open the page behind it is inert, so Tab stays inside the menu. */}
      <header
        inert={open || chooser}
        className={`sticky top-0 z-30 transition-[background-color,box-shadow] duration-500 ease-[var(--ease-glide)] ${scrolled ? "bg-base/80 shadow-[0_1px_0_var(--color-line)] backdrop-blur-xl" : ""}`}
      >
        <div
          className={`lp-drop mx-auto flex max-w-[92rem] items-center gap-3 px-4 transition-[height] duration-500 ease-[var(--ease-glide)] sm:px-8 xl:px-12 ${scrolled ? "h-16" : "h-[4.5rem]"}`}
        >
          <Link prefetch={false} href="/app/keep" className="flex items-center gap-2.5">
            <LogoMark size={34} />
            <Wordmark className="hidden sm:inline" />
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <NetworkBadge />
            <WalletButtons />
            <ThemeSwitch />
            <button
              ref={menuButton}
              type="button"
              aria-label="Open menu"
              aria-controls="app-drawer"
              aria-expanded={open}
              onClick={() => setOpen(true)}
              className="group grid size-11 shrink-0 place-items-center rounded-full bg-ink text-on-ink transition-[background-color,transform] duration-500 ease-[var(--ease-spring)] hover:bg-plum active:scale-95"
            >
              <span className="flex w-[1.1rem] flex-col gap-[5px] transition-[gap] duration-500 ease-[var(--ease-spring)] group-hover:gap-[8px]">
                <span className="h-[2px] w-full rounded bg-current" />
                <span className="h-[2px] w-full rounded bg-current" />
              </span>
            </button>
          </div>
        </div>
      </header>

      <Drawer open={open} onClose={() => setOpen(false)} pathname={pathname} />

      <main
        inert={open || chooser}
        className="mx-auto max-w-[92rem] px-4 py-10 sm:px-8 sm:py-14 xl:px-12"
      >
        {/* Each page's title rises as it opens, and its panels lift in as they scroll into view. */}
        <div key={pathname} className="mm-page">
          {children}
        </div>
      </main>
      <SmoothScroll paused={open || chooser} />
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
        className={`absolute inset-0 bg-void/40 backdrop-blur-sm transition-opacity duration-500 ease-[var(--ease-glide)] ${open ? "opacity-100" : "opacity-0"}`}
      />
      <nav
        aria-label="App"
        className={`absolute inset-y-2 right-2 flex w-[min(26rem,calc(100vw-1rem))] flex-col rounded-[1.5rem] bg-void text-white transition-transform duration-700 ease-[var(--ease-glide)] ${
          open ? "translate-x-0" : "translate-x-[110%]"
        }`}
      >
        <div className="flex h-[4.5rem] items-center justify-between px-5">
          <span className="flex items-center gap-2.5">
            <LogoMark size={30} />
            <Wordmark />
          </span>
          <button
            ref={close}
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="grid size-11 place-items-center rounded-full bg-white text-void transition-colors hover:bg-lime"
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
        <ul className="flex-1 overflow-y-auto px-3 py-2">
          {APP_PAGES.map((p, i) => {
            const active = pathname.startsWith(p.href);
            return (
              <li
                key={p.href}
                style={{ transitionDelay: open ? `${String(80 + i * 35)}ms` : "0ms" }}
                className={`transition-[opacity,translate] duration-700 ease-[var(--ease-glide)] ${open ? "translate-x-0 opacity-100" : "translate-x-6 opacity-0"}`}
              >
                <Link
                  prefetch={false}
                  href={p.href}
                  onClick={onClose}
                  aria-current={active ? "page" : undefined}
                  className={`group flex items-center justify-between rounded-2xl px-4 py-2 font-display text-[3.2rem] font-extrabold transition-colors ${active ? "text-lime" : "text-white hover:text-lilac"}`}
                >
                  {p.label}
                  <span
                    className={`size-3 rounded-full bg-lime transition-opacity ${active ? "opacity-100" : "opacity-0 group-hover:opacity-60"}`}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="flex justify-between border-t border-white/15 px-6 py-5 text-sm text-white/70">
          <Link prefetch={false} href="/" onClick={onClose} className="hover:text-white">
            Home
          </Link>
          <a href={DOCS_URL} className="hover:text-white">
            Docs
          </a>
        </div>
      </nav>
    </div>
  );
}
