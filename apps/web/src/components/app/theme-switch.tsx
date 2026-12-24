"use client";

import { useSyncExternalStore } from "react";

/** Where the app's theme is kept on this device. Read before first paint by the root layout. */
export const THEME_KEY = "underpass:theme";

type Theme = "light" | "dark";
const listeners = new Set<() => void>();
const read = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

function setTheme(t: Theme) {
  if (t === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    // Private windows may refuse storage; the choice then lasts until the tab closes.
  }
  for (const l of listeners) l();
}

/** Light or dark for the app, remembered on this device. */
export function ThemeSwitch({ className = "" }: { className?: string }) {
  const theme = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => "light" as Theme,
  );
  const dark = theme === "dark";
  return (
    <button
      type="button"
      aria-label="Dark theme"
      aria-pressed={dark}
      title={dark ? "Switch to light" : "Switch to dark"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={`group grid size-11 shrink-0 place-items-center rounded-full border border-line bg-raised text-fg transition-[border-color,transform] duration-500 ease-[var(--ease-spring)] hover:border-line-strong active:scale-95 ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-[1.15rem] transition-transform duration-700 ease-[var(--ease-spring)] group-hover:rotate-[-14deg]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {dark ? (
          <>
            <circle cx="12" cy="12" r="4.2" />
            <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
          </>
        ) : (
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        )}
      </svg>
    </button>
  );
}
