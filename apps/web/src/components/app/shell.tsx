"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { LogoMark, Wordmark } from "@/components/logo";
import { NetworkBadge } from "@/components/network-badge";
import { WalletButtons } from "./wallets";

export const APP_PAGES = [
  { href: "/app/bridge-out", label: "Bridge out", hint: "BNB → shielded ZEC", tone: "shield" },
  { href: "/app/bridge-in", label: "Bridge in", hint: "ZEC → the BNB pool", tone: "public" },
  {
    href: "/app/activity",
    label: "Activity",
    hint: "Every transfer on this device",
    tone: "neutral",
  },
  {
    href: "/app/exit",
    label: "Private exit",
    hint: "Withdraw a pool note anywhere",
    tone: "neutral",
  },
  { href: "/app/pool", label: "Pool health", hint: "Anonymity set, live", tone: "neutral" },
  {
    href: "/app/privacy",
    label: "Privacy model",
    hint: "What is hidden, what is not",
    tone: "neutral",
  },
  { href: "/app/settings", label: "Settings", hint: "Network, vault, services", tone: "neutral" },
] as const;

/** The inner app: a slim bar and a hamburger drawer. Each page stands on its own. */
export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const current = APP_PAGES.find((p) => pathname.startsWith(p.href));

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

      <header className="sticky top-0 z-30 border-b border-line bg-base/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <button
            type="button"
            aria-label="Open menu"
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
          <Link href="/app/bridge-out" className="flex items-center gap-2.5">
            <LogoMark size={28} />
            <Wordmark className="hidden sm:inline" />
          </Link>
          {current && (
            <span className="hidden font-mono text-xs tracking-wider text-faint uppercase md:inline">
              / {current.label}
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            <NetworkBadge />
            <WalletButtons />
          </div>
        </div>
      </header>

      <Drawer open={open} onClose={() => setOpen(false)} pathname={pathname} />

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">{children}</main>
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
  return (
    <div className={`fixed inset-0 z-50 ${open ? "" : "pointer-events-none"}`} aria-hidden={!open}>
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
                  href={p.href}
                  onClick={onClose}
                  className={`group flex items-center gap-4 rounded-xl px-3 py-3.5 ${active ? "bg-fg/[0.06]" : "hover:bg-fg/[0.04]"}`}
                >
                  <span className="w-6 font-mono text-xs text-faint">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="flex-1">
                    <span className="block font-display text-lg tracking-tight">{p.label}</span>
                    <span className="block text-sm text-dim">{p.hint}</span>
                  </span>
                  <span
                    className={`size-2 rounded-full ${
                      p.tone === "shield"
                        ? "bg-shield-light"
                        : p.tone === "public"
                          ? "bg-public-light"
                          : "bg-faint/50"
                    } ${active ? "" : "opacity-0 group-hover:opacity-100"} transition-opacity`}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="border-t border-line px-5 py-4 text-sm text-dim">
          <Link href="/" onClick={onClose} className="hover:text-fg">
            ← Back to home
          </Link>
        </div>
      </nav>
    </div>
  );
}
