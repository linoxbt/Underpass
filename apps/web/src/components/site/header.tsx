"use client";

import { DEFAULT_WAIT } from "@underpass/core";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ThemeSwitch } from "@/components/app/theme-switch";
import { Logo } from "@/components/logo";
import { duration } from "@/lib/format";
import { network } from "@/lib/network";
import { usePoolNumbersState, waitAtRate } from "@/lib/pool-stats";

/** `own` pages show one person's transfers: they join the menu once a wallet is connected. */
export const APP_PAGES = [
  { href: "/app/dashboard", label: "Dashboard", icon: "▦", own: true },
  { href: "/app/keep", label: "Keep", icon: "◐", own: false },
  { href: "/app/send", label: "Spend", icon: "⇉", own: false },
  { href: "/app/activity", label: "Activity", icon: "≡", own: true },
  { href: "/app/exit", label: "Withdraw", icon: "↥", own: true },
  { href: "/app/trace", label: "Trace", icon: "◎", own: false },
  { href: "/app/settings", label: "Settings", icon: "⚙", own: false },
] as const;

/** What anyone can open; the landing page has no wallet, so it lists only these. */
const OPEN_PAGES = APP_PAGES.filter((p) => !p.own);

/** The docs are served from the same site, under /docs, outside the app's router. */
export const DOCS_URL = "/docs/";

const SITE_LINKS = [
  ["/app/trace", "Trace"],
  ["/replay", "Replay"],
  ["/#privacy", "Privacy"],
  [DOCS_URL, "Docs"],
] as const;

/** App routes go through the router; anchors and the docs are plain links. */
export function SiteLink({
  href,
  children,
  ...rest
}: {
  href: string;
  children: ReactNode;
  className?: string;
  role?: string;
  "aria-current"?: "page" | undefined;
}) {
  if (href.startsWith("http"))
    return (
      <a href={href} target="_blank" rel="noreferrer" {...rest}>
        {children}
      </a>
    );
  if (href.includes("#") || href.startsWith(DOCS_URL))
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  return (
    <Link prefetch={false} href={href} {...rest}>
      {children}
    </Link>
  );
}

/** Compact live status: the network, the pool's deposits, and the wait at their recent pace. */
function LiveStatus() {
  const s = usePoolNumbersState();
  const mainnet = network.network === "mainnet";
  const bnb = s.state === "ok" ? s.numbers.bnb : null;
  const keep = usePathname().startsWith("/app/keep");
  const pace = waitAtRate(bnb, DEFAULT_WAIT);
  return (
    <span className="flex items-center gap-3 text-xs whitespace-nowrap">
      <span className="flex items-center gap-1.5">
        <span
          aria-hidden
          className={`size-1.5 animate-pulse-dot rounded-full ${mainnet ? "bg-ok" : "bg-accent"}`}
        />
        <span className="text-dim">{mainnet ? "Mainnet" : "Testnet"}</span>
      </span>
      <span className="num">Pool {bnb ? bnb.total : "…"}</span>
      {/* Keep shows the wait for the amount typed there, so the header doesn't show another. */}
      {pace && !keep ? <span className="num text-dim">Wait ~{duration(pace)}</span> : null}
    </span>
  );
}

function AppMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div
      ref={ref}
      className="relative"
      onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
    >
      <button
        type="button"
        // A mouse has already opened it by hovering, so its click must not close it again.
        onClick={(e) =>
          setOpen((o) => (e.nativeEvent as PointerEvent).pointerType === "mouse" || !o)
        }
        aria-expanded={open}
        aria-controls="app-menu"
        className="flex items-center gap-1 rounded-full px-3 py-1.5 text-sm text-fg/80 hover:text-fg"
      >
        App{" "}
        <span aria-hidden className={`text-[10px] transition ${open ? "rotate-180" : ""}`}>
          ▾
        </span>
      </button>
      {open && (
        <div id="app-menu" className="absolute top-full left-0 pt-2">
          <div className="w-64 animate-rise rounded-2xl border border-line bg-raised p-2 shadow-float">
            {OPEN_PAGES.map((p) => (
              <Link
                key={p.href}
                prefetch={false}
                href={p.href}
                className="flex items-center gap-3 rounded-xl p-2.5 text-sm font-medium hover:bg-soft"
              >
                <span
                  aria-hidden
                  className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-raised"
                >
                  {p.icon}
                </span>
                {p.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The site header, one floating pill on every page. App pages pass their wallet buttons in,
 * which also turns its links into the app's pages and shows the live status.
 */
export function Header({
  wallet,
  connected = false,
  activity = false,
  inert = false,
}: {
  wallet?: ReactNode;
  /** A BNB wallet is connected, so the pages about its own transfers are listed. */
  connected?: boolean;
  /** Payments made without a BNB wallet are in this browser, so Activity is listed. */
  activity?: boolean;
  inert?: boolean;
}) {
  const path = usePathname();
  const app = wallet !== undefined;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // While the sheet is open the page behind it is inert, so Tab stays in the header.
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const wide = window.matchMedia("(min-width: 1024px)");
    const close = () => setOpen(false);
    const behind = document.querySelectorAll("main, footer");
    behind.forEach((el) => el.setAttribute("inert", ""));
    document.addEventListener("keydown", esc);
    wide.addEventListener("change", close);
    document.body.style.overflow = "hidden";
    return () => {
      behind.forEach((el) => el.removeAttribute("inert"));
      document.removeEventListener("keydown", esc);
      wide.removeEventListener("change", close);
      document.body.style.overflow = "";
    };
  }, [open]);

  const pages = (
    connected
      ? APP_PAGES
      : activity
        ? APP_PAGES.filter((p) => !p.own || p.href === "/app/activity")
        : OPEN_PAGES
  ).map((p) => [p.href, p.label] as const);
  const links = app ? pages : SITE_LINKS;
  const sheet = app ? [...pages, [DOCS_URL, "Docs"] as const] : [...pages, ...SITE_LINKS.slice(1)];

  return (
    <header inert={inert} className="sticky top-0 z-40 px-3 pt-3 sm:px-4">
      <div className="mx-auto flex h-14 max-w-[84rem] items-center justify-between gap-3 rounded-full border border-line bg-raised/90 pr-2 pl-4 shadow-card backdrop-blur-md sm:pl-5">
        <div className="flex items-center gap-4 xl:gap-6">
          <Link
            prefetch={false}
            href="/"
            aria-label="Underpass home"
            className="flex items-center rounded"
          >
            <Logo compact={app} />
          </Link>
          <nav aria-label="Main" className="hidden items-center lg:flex">
            {!app && <AppMenu />}
            {links.map(([href, label]) => {
              const on = app && path.startsWith(href);
              return (
                <SiteLink
                  key={href}
                  href={href}
                  aria-current={on ? "page" : undefined}
                  className={`rounded-full px-2 py-1.5 text-sm transition min-[90rem]:px-3 ${on ? "bg-soft font-medium text-fg" : "text-fg/70 hover:text-fg"}`}
                >
                  {label}
                </SiteLink>
              );
            })}
          </nav>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2">
          {app ? (
            <>
              <div className="hidden rounded-full bg-soft px-3 py-1.5 xl:block">
                <LiveStatus />
              </div>
              <ThemeSwitch className="hidden sm:grid" />
              {wallet}
            </>
          ) : (
            <>
              <Link
                prefetch={false}
                href="/app/send"
                className="hidden rounded-full px-4 py-2 text-sm text-fg/80 hover:text-fg lg:block"
              >
                Spend
              </Link>
              <Link prefetch={false} href="/app" className="btn btn-primary px-4 py-2">
                Open app
              </Link>
            </>
          )}
          <button
            ref={button}
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="site-menu"
            className="grid size-10 place-items-center rounded-full hover:bg-soft lg:hidden"
          >
            <span aria-hidden className="relative block h-3 w-4">
              <span
                className={`absolute left-0 h-[1.5px] w-4 bg-fg transition ${open ? "top-1.5 rotate-45" : "top-0"}`}
              />
              <span
                className={`absolute top-1.5 left-0 h-[1.5px] w-4 bg-fg transition ${open ? "opacity-0" : ""}`}
              />
              <span
                className={`absolute left-0 h-[1.5px] w-4 bg-fg transition ${open ? "top-1.5 -rotate-45" : "top-3"}`}
              />
            </span>
          </button>
        </div>
      </div>
      {open && (
        <div
          id="site-menu"
          className="fixed inset-x-0 top-[72px] bottom-0 z-40 overflow-y-auto bg-base/95 px-3 pb-6 backdrop-blur-md lg:hidden"
          onClick={(e) => {
            // A tap on a link or on the empty space around the sheet closes it.
            const el = e.target as HTMLElement;
            if (el === e.currentTarget || el.closest("a")) setOpen(false);
          }}
        >
          <nav
            aria-label="Menu"
            className="mx-auto mt-2 max-w-[84rem] animate-rise rounded-3xl border border-line bg-raised p-2 shadow-float"
          >
            {sheet.map(([href, label]) => {
              const on = app && path.startsWith(href);
              return (
                <SiteLink
                  key={href}
                  href={href}
                  aria-current={on ? "page" : undefined}
                  className={`flex items-center justify-between rounded-2xl px-4 py-3 text-[17px] ${on ? "bg-soft font-medium" : ""}`}
                >
                  {label}
                  <span aria-hidden className="text-faint">
                    ›
                  </span>
                </SiteLink>
              );
            })}
            <div className="mt-2 flex min-h-12 items-center justify-between gap-3 border-t border-line px-3 pt-3 pb-1">
              <LiveStatus />
              {app && <ThemeSwitch />}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
