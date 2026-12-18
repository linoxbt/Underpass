import Link from "next/link";
import type { ReactNode } from "react";
import { Directions } from "@/components/landing/directions";
import { LiveCount, LiveStrip } from "@/components/landing/live-strip";
import { Mosaic } from "@/components/landing/mosaic";
import { FocusText, Reveal } from "@/components/landing/motion";
import { Logo, LogoMark } from "@/components/logo";

const STACK = [
  "Privacy Pools v2",
  "0xbow relayer",
  "NEAR Intents 1Click",
  "Zcash shielded pool",
  "NoirWallet",
  "BNB Chain",
];
const HIDDEN = [
  "Which BSC wallet funds which Zcash wallet",
  "Your Zcash balance and history",
  "The swap on NEAR",
  "Who owns a bridged-in note",
];
const PUBLIC = [
  "That your wallet deposited into the pool",
  "The relayer's withdrawal and the swap payout",
  "Amounts on BNB Chain",
  "Your IP, to the services your browser calls",
];
const FAQ = [
  [
    "Is this a mixer?",
    "No. Privacy Pools only admits deposits its Association Set Provider approves, and anything declined can always leave by ragequit. It lets people with clean funds stop broadcasting which wallets are theirs.",
  ],
  [
    "What exactly is private?",
    "Which BSC wallet funds which Zcash wallet. That one link is broken. Deposits on BNB Chain are public, and so are the relayer's withdrawal and the swap's payout.",
  ],
  [
    "Why do I have to wait?",
    "A withdrawal right after your deposit is easy to match. Underpass holds your note until at least 5 more deposits and 24 hours have passed, and shows you the live count.",
  ],
  [
    "Who holds my funds?",
    "Nobody but you. Underpass is a static site with no server. Keys and records stay encrypted in your browser, and contracts and protocols do the rest.",
  ],
  [
    "What does it cost?",
    "The relayer's fee (about 0.1%), NEAR Intents' swap spread, and a few cents of BSC gas for one-time addresses.",
  ],
  [
    "Which wallets do I need?",
    "Any BNB Chain wallet (MetaMask, Rabby, Trust, WalletConnect) and NoirWallet for Zcash.",
  ],
];

export default function Landing() {
  return (
    <div className="relative overflow-x-clip bg-void">
      <Hero />

      {/* the one promise, coming into focus as you read it */}
      <section className="mx-auto max-w-6xl px-5 py-32 sm:px-8 sm:py-44">
        <p className="eyebrow mb-10">What the chain sees</p>
        <FocusText
          className="font-display text-[2.1rem] leading-[1.12] font-medium tracking-[-0.035em] sm:text-6xl"
          text="Your deposit is public. The withdrawal is public. The swap payout is public. Which wallet funded which is not."
          accent={["not."]}
        />
      </section>

      <Reveal className="mx-auto max-w-7xl px-5 sm:px-8">
        <LiveStrip />
      </Reveal>

      {/* directions */}
      <section id="how" className="mx-auto max-w-7xl scroll-mt-10 px-5 py-32 sm:px-8">
        <Reveal>
          <p className="eyebrow">How it works</p>
          <h2 className="mt-5 font-display text-5xl leading-[0.95] font-semibold tracking-[-0.045em] uppercase sm:text-7xl">
            Two directions.
            <span className="block text-dim">One promise.</span>
          </h2>
        </Reveal>
        <Reveal className="mt-14" delay={120}>
          <Directions />
        </Reveal>
      </section>

      {/* the stack, as a slow ticker */}
      <div className="relative overflow-hidden border-y border-line py-7">
        <div className="flex w-max animate-marquee gap-14 pr-14">
          {[...STACK, ...STACK].map((s, i) => (
            <span
              key={i}
              className="flex items-center gap-14 font-display text-3xl tracking-tight whitespace-nowrap text-dim uppercase sm:text-4xl"
            >
              {s}
              <LogoMark size={26} />
            </span>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-void" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-void" />
      </div>

      {/* hidden vs public */}
      <section id="privacy" className="mx-auto max-w-7xl scroll-mt-10 px-5 py-32 sm:px-8">
        <Reveal>
          <p className="eyebrow">Honest by design</p>
          <h2 className="mt-5 max-w-4xl font-display text-5xl leading-[0.95] font-semibold tracking-[-0.045em] uppercase sm:text-7xl">
            One link broken.
            <span className="block text-dim">The rest, disclosed.</span>
          </h2>
        </Reveal>
        <div className="mt-14 grid gap-5 md:grid-cols-2">
          <Reveal>
            <div className="group relative h-full overflow-hidden rounded-[1.75rem] border border-line bg-base p-8 sm:p-10">
              <div aria-hidden className="glow-shield absolute inset-0 opacity-70" />
              <p className="eyebrow relative text-shield-light">Hidden</p>
              <ul className="relative mt-8 space-y-4 font-display text-xl tracking-tight sm:text-2xl">
                {HIDDEN.map((h, i) => (
                  <li
                    key={h}
                    className="focus-pull"
                    style={{ animationDelay: `0ms, ${String(i * 1.4)}s` }}
                  >
                    {h}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
          <Reveal delay={120}>
            <div className="relative h-full overflow-hidden rounded-[1.75rem] border border-line bg-base p-8 sm:p-10">
              <div aria-hidden className="glow-public absolute inset-0 opacity-70" />
              <p className="eyebrow relative text-public-light">Public</p>
              <ul className="relative mt-8 space-y-4 font-display text-xl tracking-tight text-dim sm:text-2xl">
                {PUBLIC.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </section>

      {/* faq */}
      <section id="faq" className="mx-auto max-w-4xl scroll-mt-10 px-5 pb-32 sm:px-8">
        <Reveal>
          <h2 className="font-display text-5xl font-semibold tracking-[-0.045em] uppercase">
            Questions
          </h2>
        </Reveal>
        <div className="mt-10 border-b border-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group border-t border-line py-6">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 font-display text-xl tracking-tight">
                {q}
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line text-dim transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-4 max-w-3xl leading-relaxed text-dim">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <Footer />

      {/* the floating action, as on the template */}
      <Link
        href="/app/bridge"
        aria-label="Launch app"
        className="fixed right-5 bottom-20 z-40 grid size-14 place-items-center rounded-full bg-ember text-fg shadow-lg shadow-ember/30 transition-transform hover:scale-105 sm:right-7"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M5 19L19 5M9 5h10v10" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Link>
    </div>
  );
}

function Hero() {
  return (
    <section className="relative h-[100svh] min-h-[40rem] p-2.5 sm:p-4">
      {/* the corona that bleeds past the frame */}
      <div
        aria-hidden
        className="eclipse pointer-events-none absolute top-[44%] left-1/2 size-[min(72vw,62rem)] -translate-x-1/2 -translate-y-1/2 opacity-70 blur-[60px]"
      />
      <div className="relative flex h-full flex-col overflow-hidden rounded-[1.75rem] border border-ember/30 bg-void sm:rounded-[2.25rem]">
        <div
          aria-hidden
          className="eclipse pointer-events-none absolute top-[44%] left-1/2 size-[min(72vw,62rem)] -translate-x-1/2 -translate-y-1/2 opacity-25 blur-[40px]"
        />
        <Mosaic className="absolute inset-0 size-full" cy={0.44} />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-void via-void/70 to-transparent"
        />

        <nav className="relative z-10 flex items-center justify-between gap-4 p-4 sm:p-6">
          <Link href="/" className="focus-in">
            <Logo />
          </Link>
          <div className="focus-in flex items-center gap-1 rounded-full border border-line bg-raised/60 p-1 backdrop-blur-xl [animation-delay:120ms]">
            <span className="hidden items-center gap-1 px-2 text-sm text-dim lg:flex">
              <NavLink href="#how" icon>
                How it works
              </NavLink>
              <NavLink href="#privacy">Privacy</NavLink>
              <NavLink href="#faq">FAQ</NavLink>
              <NavLink href="/app/pool">Pool</NavLink>
            </span>
            <a
              href="https://zknoir.com"
              target="_blank"
              rel="noreferrer"
              className="hidden rounded-full border border-ember/70 px-4 py-2 text-sm transition-colors hover:bg-ember/15 sm:inline-flex"
            >
              Get NoirWallet
            </a>
            <Link href="/app/bridge" className="btn btn-primary py-2">
              Launch app
            </Link>
          </div>
        </nav>

        <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-16 text-center">
          <h1 className="font-display text-[clamp(2.3rem,8.4vw,7.6rem)] leading-[0.92] font-semibold tracking-[-0.045em] uppercase">
            <span className="block sm:-translate-x-[6%]">
              <Word pull delay={0}>
                Cross
              </Word>{" "}
              <Word delay={120}>from BNB</Word>
            </span>
            <span className="block sm:translate-x-[4%]">
              <Word delay={240}>to</Word>{" "}
              <Word pull delay={360} phase={3.5}>
                shielded
              </Word>{" "}
              <Word delay={420}>zcash</Word>
            </span>
            <span className="block sm:translate-x-[10%]">
              <Word delay={540}>without a</Word>{" "}
              <Word pull delay={660} phase={1.8}>
                trail.
              </Word>
            </span>
          </h1>
          <div className="focus-in mt-12 flex flex-wrap justify-center gap-3 [animation-delay:800ms]">
            <Link href="/app/bridge" className="btn btn-primary px-7 py-3.5">
              Launch app
            </Link>
            <a
              href="#how"
              className="btn border border-line bg-raised/70 px-6 py-3.5 backdrop-blur hover:bg-raised"
            >
              <LogoMark size={18} />
              How it works
            </a>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-5 pb-5 font-mono text-[0.68rem] tracking-[0.14em] text-faint uppercase sm:px-7 sm:pb-6">
          <span>Privacy Pools × NEAR Intents × Zcash</span>
          <LiveCount />
        </div>
      </div>
    </section>
  );
}

function Word({
  children,
  delay,
  pull = false,
  phase = 0,
}: {
  children: ReactNode;
  delay: number;
  pull?: boolean;
  phase?: number;
}) {
  return (
    <span
      className={`inline-block ${pull ? "focus-pull" : "focus-in"}`}
      style={{
        animationDelay: pull ? `${String(delay)}ms, ${String(1.6 + phase)}s` : `${String(delay)}ms`,
      }}
    >
      {children}
    </span>
  );
}

function NavLink({ href, children, icon }: { href: string; children: ReactNode; icon?: boolean }) {
  return (
    <a
      href={href}
      className="flex items-center gap-1.5 rounded-full px-3 py-2 transition-colors hover:text-fg"
    >
      {icon && <span className="size-2.5 rounded-full border-l-2 border-fg/80" />}
      {children}
    </a>
  );
}

function Footer() {
  return (
    <footer className="relative overflow-hidden border-t border-line">
      <div
        aria-hidden
        className="eclipse pointer-events-none absolute -bottom-[38vw] left-1/2 size-[80vw] -translate-x-1/2 opacity-60 blur-[50px]"
      />
      <div className="relative mx-auto max-w-7xl px-5 pt-24 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-8">
          <div>
            <LogoMark size={56} />
            <p className="mt-6 max-w-sm text-dim">The quiet way between BNB Chain and Zcash.</p>
          </div>
          <Link href="/app/bridge" className="btn btn-primary px-7 py-3.5">
            Launch app
          </Link>
        </div>
      </div>
      <p
        aria-hidden
        className="relative mt-16 -mb-[0.2em] text-center font-display text-[15.6vw] leading-none font-semibold tracking-[-0.06em] whitespace-nowrap text-fg/90 uppercase select-none"
      >
        underpass
      </p>
      <div className="relative border-t border-line bg-void/60 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-4 px-5 py-5 text-xs text-faint sm:px-8">
          <span>BNB Chain privacy hackathon · MIT · no server, no accounts, no tracking</span>
          <span className="flex gap-5">
            <a href="https://github.com/linoxbt/underpass" className="hover:text-fg">
              GitHub
            </a>
            <Link href="/app/privacy" className="hover:text-fg">
              Privacy
            </Link>
            <Link href="/app/settings" className="hover:text-fg">
              Build
            </Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
