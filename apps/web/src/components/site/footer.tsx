import { DOCS_URL, SiteLink } from "@/components/site/header";
import { Logo } from "@/components/logo";

const REPO = "https://github.com/linoxbt/underpass";
const COLS = [
  [
    "App",
    [
      ["Keep", "/app/keep"],
      ["Spend", "/app/send"],
      ["Bring back", "/app/keep?dir=in"],
      ["Settings", "/app/settings"],
    ],
  ],
  [
    "Proof",
    [
      ["Trace", "/app/trace"],
      ["Replay", "/replay"],
      ["Evidence", `${REPO}/tree/main/evidence`],
      ["Limits", `${REPO}/blob/main/docs/limits.md`],
    ],
  ],
  [
    "Links",
    [
      ["Docs", DOCS_URL],
      ["Privacy", "/#privacy"],
      ["GitHub", REPO],
      ["NoirWallet", "https://zknoir.com"],
    ],
  ],
] as const;

/** Four columns, a hairline, and the name set as large as the page is wide. */
export function Footer() {
  return (
    <footer className="overflow-hidden border-t border-line bg-raised">
      <div className="mx-auto grid max-w-[84rem] grid-cols-2 gap-x-6 gap-y-10 px-5 pt-14 pb-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="col-span-2 md:col-span-1">
          <Logo />
          <p className="mt-4 max-w-xs text-sm text-dim">
            Get paid in BNB. Keep it in shielded Zcash. Spend it when you need to.
          </p>
        </div>
        {COLS.map(([title, links]) => (
          <div key={title} className="flex flex-col items-start gap-2.5 text-sm">
            <span className="mb-1 font-medium">{title}</span>
            {links.map(([name, href]) => (
              <SiteLink key={name} href={href} className="text-dim hover:text-fg">
                {name}
              </SiteLink>
            ))}
          </div>
        ))}
      </div>
      <div className="mx-auto flex max-w-[84rem] items-center justify-between gap-4 border-t border-line px-5 py-5 text-xs text-faint">
        <span>© 2026 Underpass · MIT</span>
        <SiteLink href={REPO} className="hover:text-fg">
          GitHub ↗
        </SiteLink>
      </div>
      <div
        aria-hidden
        className="pointer-events-none mx-auto -mb-[0.16em] max-w-[84rem] px-5 text-[clamp(64px,19.5vw,310px)] leading-none font-semibold tracking-[-0.07em] text-soft select-none"
      >
        Underpass
      </div>
    </footer>
  );
}
