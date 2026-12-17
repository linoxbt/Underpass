import Link from "next/link";
import { Expander } from "@/components/landing/expander";
import { HeroArch } from "@/components/landing/hero-arch";
import { LiveStrip } from "@/components/landing/live-strip";
import { Logo, LogoMark } from "@/components/logo";

const OUT_STEPS = [
  ["Deposit", "Your BNB goes into Privacy Pools on BNB Chain. Public, and that's fine."],
  ["Blend", "Underpass waits for 5 later deposits and 24 hours, so yours is one of many."],
  ["Relay", "A relayer withdraws to a one-time address. Your wallet never signs it."],
  ["Swap", "NEAR Intents swaps with confidentiality on and pays your shielded Zcash address."],
];
const IN_STEPS = [
  ["Pay", "Send ZEC from NoirWallet's shielded balance. Sender and amount stay hidden."],
  ["Land", "1Click pays BNB to a one-time address that exists only in your browser."],
  ["Pool", "That address deposits into Privacy Pools under a one-time account."],
  ["Exit", "Whenever you like, the relayer withdraws the note to any address you name."],
];
const STACK = [
  ["Privacy Pools v2", "0xbow · BNB Chain", "Zero-knowledge pool with an ASP compliance gate."],
  ["0xbow relayer", "Gasless withdrawals", "Submits the proof, so no wallet of yours pays gas."],
  ["NEAR Intents 1Click", "Confidential swaps", "BNB ⇄ ZEC with confidentiality set to advanced."],
  ["Zcash + NoirWallet", "Shielded pool", "Payouts land, and payments leave, shielded."],
];
const FAQ = [
  [
    "Is this a mixer?",
    "No. Privacy Pools only admits deposits its Association Set Provider approves, and anything declined can always leave by ragequit. It lets people with clean funds stop broadcasting which wallets are theirs.",
  ],
  [
    "What exactly is private?",
    "Which BSC wallet funds which Zcash wallet. That one link is broken. Deposits on BNB Chain are public, and so are the relayer's withdrawal and the swap's payout. The privacy model page lists every public event.",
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
    <div className="relative overflow-x-clip">
      <div className="border-b border-line bg-ember-deep/60 px-4 py-2.5 text-center text-sm text-ember-light">
        <span className="hidden sm:inline">Built for the BNB Chain privacy hackathon · </span>
        Privacy Pools × NEAR Intents × Zcash{" "}
        <Link href="/app/privacy" className="underline underline-offset-4">
          Read the privacy model →
        </Link>
      </div>

      <nav className="mx-auto flex h-20 max-w-7xl items-center gap-8 px-5 sm:px-8">
        <Link href="/">
          <Logo />
        </Link>
        <div className="hidden items-center gap-7 text-sm text-dim md:flex">
          <a href="#how" className="hover:text-fg">
            How it works
          </a>
          <a href="#privacy" className="hover:text-fg">
            Privacy
          </a>
          <a href="#faq" className="hover:text-fg">
            FAQ
          </a>
          <Link href="/app/pool" className="hover:text-fg">
            Pool health
          </Link>
        </div>
        <Link href="/app/bridge-out" className="btn btn-primary ml-auto">
          Launch app
        </Link>
      </nav>

      {/* hero */}
      <section className="relative mx-auto max-w-7xl px-5 pt-10 pb-20 sm:px-8 lg:pt-20">
        <div
          aria-hidden
          className="glow-shield absolute -top-24 -left-40 -z-10 size-[44rem] animate-drift opacity-70"
        />
        <div
          aria-hidden
          className="glow-public absolute -top-24 -right-40 -z-10 size-[44rem] animate-drift opacity-60 [animation-delay:-9s]"
        />
        <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <p className="eyebrow animate-reveal">Privacy bridge · BNB Chain ⇄ Zcash</p>
            <h1 className="mt-6 animate-reveal font-display text-[2.9rem] leading-[0.98] font-medium tracking-[-0.045em] uppercase [animation-delay:80ms] sm:text-7xl lg:text-[4.6rem]">
              Cross from BNB&nbsp;Chain
              <span className="block py-1 font-normal tracking-[-0.03em] normal-case text-shield-light italic">
                to shielded zcash,
              </span>
              without a trail.
            </h1>
            <p className="mt-8 max-w-xl animate-reveal text-lg leading-relaxed text-dim [animation-delay:160ms]">
              Underpass moves value between BNB Chain and Zcash through Privacy Pools and
              confidential NEAR Intents swaps.{" "}
              <span className="text-fg">
                Nobody can tell which BSC wallet funds which Zcash wallet.
              </span>
            </p>
            <div className="mt-10 flex animate-reveal flex-wrap gap-3 [animation-delay:240ms]">
              <Link href="/app/bridge-out" className="btn btn-primary px-6 py-3.5">
                Bridge to Zcash
              </Link>
              <Link href="/app/bridge-in" className="btn btn-ghost px-6 py-3.5">
                Bridge to BNB Chain
              </Link>
            </div>
          </div>
          <HeroArch className="w-full animate-reveal [animation-delay:200ms]" />
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <LiveStrip />
      </div>

      {/* directions */}
      <section id="how" className="mx-auto max-w-7xl px-5 py-24 sm:px-8">
        <p className="eyebrow">Two directions, one promise</p>
        <div className="mt-8 border-b border-line">
          <Expander
            index="01"
            tone="shield"
            title={
              <>
                Bridge out <span className="text-shield-light">→ ZEC</span>
              </>
            }
            summary="BNB leaves a pool nobody can trace and arrives in your shielded Zcash wallet."
          >
            <Steps steps={OUT_STEPS} tone="shield" />
          </Expander>
          <Expander
            index="02"
            tone="public"
            title={
              <>
                Bridge in <span className="text-public-light">→ BNB</span>
              </>
            }
            summary="Shielded ZEC becomes a private pool note on BNB Chain, owned by no wallet you've used."
          >
            <Steps steps={IN_STEPS} tone="public" />
          </Expander>
        </div>
      </section>

      {/* stack */}
      <section className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
        <div className="grid gap-px overflow-hidden rounded-3xl border border-line bg-line md:grid-cols-4">
          {STACK.map(([name, tag, body], i) => (
            <div key={name} className="relative bg-base p-7">
              <span className="font-mono text-xs text-faint">{String(i + 1).padStart(2, "0")}</span>
              <p className="mt-10 font-display text-xl tracking-tight">{name}</p>
              <p className="eyebrow mt-1">{tag}</p>
              <p className="mt-4 text-sm leading-relaxed text-dim">{body}</p>
              {i < STACK.length - 1 && (
                <span className="absolute top-8 right-6 hidden text-faint md:block">→</span>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* privacy split */}
      <section id="privacy" className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
        <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="eyebrow">Honest by design</p>
            <h2 className="mt-4 font-display text-4xl font-medium tracking-[-0.035em] uppercase sm:text-5xl">
              One link broken.{" "}
              <span className="text-dim normal-case">Everything else, disclosed.</span>
            </h2>
            <p className="mt-6 max-w-md leading-relaxed text-dim">
              Privacy tools that overclaim get people hurt. Underpass states the one thing it hides
              and every public event it leaves, and gives you a receipt for each transfer.
            </p>
            <Link href="/app/privacy" className="btn btn-ghost mt-8">
              Full privacy model
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="glass relative overflow-hidden rounded-2xl p-7">
              <div aria-hidden className="glow-shield absolute inset-0 -z-10" />
              <p className="eyebrow text-shield-light">Hidden</p>
              <ul className="mt-5 space-y-3 text-sm">
                <li>Which BSC wallet funds which Zcash wallet</li>
                <li>Your Zcash balance and history</li>
                <li>The swap on NEAR</li>
                <li>Who owns a bridge-in note</li>
              </ul>
            </div>
            <div className="glass relative overflow-hidden rounded-2xl p-7">
              <div aria-hidden className="glow-public absolute inset-0 -z-10" />
              <p className="eyebrow text-public-light">Public</p>
              <ul className="mt-5 space-y-3 text-sm text-dim">
                <li>That your wallet deposited into the pool</li>
                <li>The relayer&apos;s withdrawal and the swap payout</li>
                <li>Amounts on BNB Chain</li>
                <li>Your IP, to the services your browser calls</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* get started */}
      <section className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
        <p className="eyebrow">Get started</p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {[
            [
              "Install NoirWallet",
              "The Zcash wallet Underpass pays and spends from.",
              "https://zknoir.com",
              "zknoir.com ↗",
            ],
            [
              "Connect a BNB wallet",
              "It only signs: once to unlock your vault, once for your pool account.",
              "/app/bridge-out",
              "Open the app",
            ],
            [
              "Watch the pool",
              "See how many deposits you'd hide among before you start.",
              "/app/pool",
              "Pool health",
            ],
          ].map(([t, b, href, cta], i) => (
            <a
              key={t}
              href={href}
              className="glass group rounded-2xl p-7 transition-colors hover:border-line-strong"
            >
              <span className="font-mono text-xs text-faint">0{i + 1}</span>
              <p className="mt-8 font-display text-2xl tracking-tight">{t}</p>
              <p className="mt-3 text-sm leading-relaxed text-dim">{b}</p>
              <p className="mt-8 text-sm text-ember-light group-hover:underline">{cta}</p>
            </a>
          ))}
        </div>
      </section>

      {/* faq */}
      <section id="faq" className="mx-auto max-w-4xl px-5 pb-28 sm:px-8">
        <h2 className="font-display text-4xl font-medium tracking-[-0.035em] uppercase">
          Questions
        </h2>
        <div className="mt-8 border-b border-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group border-t border-line py-6">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 font-display text-xl tracking-tight">
                {q}
                <span className="text-2xl text-dim transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-4 max-w-3xl leading-relaxed text-dim">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="relative border-t border-line">
        <div aria-hidden className="glow-ember absolute inset-x-0 bottom-0 -z-10 h-80" />
        <div className="mx-auto flex max-w-7xl flex-col items-center px-5 pt-20 pb-10 text-center sm:px-8">
          <LogoMark size={72} />
          <p className="mt-6 font-display text-5xl font-medium tracking-[-0.05em] sm:text-7xl">
            underpass
          </p>
          <p className="mt-4 max-w-md text-dim">The quiet way between BNB Chain and Zcash.</p>
          <Link href="/app/bridge-out" className="btn btn-primary mt-8 px-7 py-3.5">
            Launch app
          </Link>
          <div className="mt-16 flex w-full flex-wrap justify-between gap-4 border-t border-line pt-6 text-xs text-faint">
            <span>MIT licensed · no server, no accounts, no tracking</span>
            <span className="flex gap-5">
              <a href="https://github.com/linoxbt/underpass" className="hover:text-fg">
                GitHub
              </a>
              <Link href="/app/privacy" className="hover:text-fg">
                Privacy model
              </Link>
              <Link href="/app/settings" className="hover:text-fg">
                Build info
              </Link>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Steps({ steps, tone }: { steps: string[][]; tone: "shield" | "public" }) {
  return (
    <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map(([t, b], i) => (
        <li key={t} className="glass rounded-2xl p-6">
          <span
            className={`font-mono text-xs ${tone === "shield" ? "text-shield-light" : "text-public-light"}`}
          >
            STEP {i + 1}
          </span>
          <p className="mt-6 font-display text-xl tracking-tight">{t}</p>
          <p className="mt-2 text-sm leading-relaxed text-dim">{b}</p>
        </li>
      ))}
    </ol>
  );
}
