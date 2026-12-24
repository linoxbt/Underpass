import { ANONYMITY_GATE_DEFAULTS as WAIT, RELEASE_DELAY } from "@underpass/core";
import Link from "next/link";
import type { ReactNode } from "react";
import { Beam } from "@/components/landing/beam";
import { How } from "@/components/landing/how";
import { Reveal } from "@/components/landing/motion";
import { RelayerFee, RelayerFeeSentence } from "@/components/landing/pool-stats";
import { Stats } from "@/components/landing/stats";
import { Logo, LogoMark } from "@/components/logo";
import { between as span } from "@/lib/format";
import { network } from "@/lib/network";
import deposit from "../../../../evidence/chain/bridge-out/1-deposit.json";
import zcashPayout from "../../../../evidence/chain/bridge-out/5-zcash.json";
import payPeople from "../../../../evidence/chain/pay-people/payouts.json";
import claims from "../../../../evidence/claims.json";

const BUILT_ON = [
  ["Privacy Pools v2", "0xbow", "The shielded pool on BNB Chain your deposit joins."],
  ["Relayer", "0xbow", "Withdraws for you, so your wallet never signs the exit."],
  ["1Click", "NEAR Intents", "Swaps BNB and ZEC confidentially, across chains."],
  ["Shielded pool", "Zcash", "Hides who receives the ZEC on arrival."],
  ["NoirWallet", "Zcash wallet", "Holds and sends shielded ZEC from your browser."],
  ["Association Set", "0xbow ASP", "Keeps illicit funds out, so the pool stays usable."],
] as const;

const FAQ = [
  [
    "Is this a mixer?",
    "No. Privacy Pools only admits deposits its Association Set Provider approves, and anything declined can always leave by ragequit. It lets people with clean funds stop broadcasting which wallets are theirs.",
  ],
  [
    "What exactly is private?",
    <>
      When you keep BNB in Zcash: which BNB Chain wallet funds which Zcash wallet. Your deposit, the
      relayer&apos;s withdrawal and the swap&apos;s deposit are public, and the Zcash payout is
      shielded. When you spend, no explorer shows which Zcash wallet paid, or who else it paid; the
      payouts and their amounts are public.{" "}
      <Link prefetch={false} href="/replay#analyst" className="underline underline-offset-2">
        What an analyst could still work out
      </Link>
    </>,
  ],
  [
    "Why do I have to wait?",
    `A withdrawal soon after a deposit is easy to match to it. Underpass holds your note until at least ${String(WAIT.minLaterDeposits)} more deposits big enough to hide it and ${String(WAIT.minAgeSeconds / 3600)} hours have passed, then releases it at a random time ${span(RELEASE_DELAY.minSeconds, RELEASE_DELAY.maxSeconds, " to ")} later. It shows you the live count. Spending from shielded Zcash has no such wait.`,
  ],
  [
    "Who holds my funds?",
    "Nobody but you. Keys and records stay encrypted in your browser, and contracts and protocols do the rest. Underpass's small server only relays 1Click calls and sends optional ready notifications; it never holds keys or funds.",
  ],
  [
    "What does it cost?",
    <>
      <RelayerFeeSentence />, the NEAR Intents swap spread, and a little BNB Chain gas for one-time
      addresses.
    </>,
  ],
  [
    "Which wallets do I need?",
    "Any BNB Chain wallet (MetaMask, Rabby, Trust or WalletConnect) and NoirWallet for Zcash.",
  ],
] as const;

/** The headline from evidence/claims.json: how many addresses sit between the two ends. */
const head = claims.claims.bridge_out_unlinked;
if (head.value !== 0) throw new Error("the hero assumes none of the addresses is the wallet");
const between = head.unit.match(/of (\d+)/)?.[1] ?? "";

/* The receipts the landing shows, all read from evidence/: nothing on this page is made up. */
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const zec = (zat: number) => (zat / 1e8).toFixed(8);
const RECEIPT = {
  wallet: short(deposit.from),
  depositBnb: deposit.value.replace(" BNB", ""),
  depositUrl: deposit.explorer,
  depositDay: day(deposit.time),
  between: Number(claims.claims.bridge_out_deposits_between.value),
  payoutZec: zec(Number(claims.claims.bridge_out_delivered.value)),
  payoutUrl: zcashPayout.explorer,
  payoutDay: day(zcashPayout.time),
  spendDay: day(payPeople.payouts[0]?.time ?? ""),
  spends: payPeople.payouts.map((x, i) => ({
    who: `Test account ${String(i + 1)}`,
    amount: x.amount,
    url: x.explorer,
  })),
};

export default function Landing() {
  return (
    <div className="lp relative overflow-x-clip">
      <div className="lp-grain" aria-hidden />
      {/* Without JavaScript nothing scrolls into view, so show every section at once. */}
      <noscript>
        <style>{".reveal{opacity:1;filter:none;transform:none}"}</style>
      </noscript>
      <Nav />
      <main>
        {/* hero */}
        <section className="relative flex min-h-[100svh] flex-col items-center justify-end px-5 pb-[12vh]">
          <Beam className="absolute inset-0" />
          <div className="relative max-w-5xl text-center">
            <h1 className="lp-h lp-rise text-[clamp(2.1rem,5.2vw,4rem)] [animation-delay:200ms]">
              <span className="block text-balance">Earn it where everyone looks.</span>
              <span className="block text-balance">Keep it where no one can.</span>
              <span className="block text-balance">Spend it without a trail.</span>
            </h1>
            <p className="lp-sub lp-rise mx-auto mt-5 max-w-md text-[0.95rem] leading-relaxed [animation-delay:380ms]">
              Get paid in BNB and hold it as shielded Zcash that no one can connect to that wallet.
            </p>
            <p className="lp-rise mt-3 text-[0.78rem] text-white/50 [animation-delay:460ms]">
              On mainnet:{" "}
              <a
                href={RECEIPT.depositUrl}
                className="underline decoration-white/25 underline-offset-2 hover:text-white"
                target="_blank"
                rel="noreferrer"
              >
                {RECEIPT.depositBnb} BNB went in
              </a>{" "}
              on {RECEIPT.depositDay} and came out as{" "}
              <a
                href={RECEIPT.payoutUrl}
                className="underline decoration-white/25 underline-offset-2 hover:text-white"
                target="_blank"
                rel="noreferrer"
              >
                shielded ZEC
              </a>{" "}
              on {RECEIPT.payoutDay}. None of the <span className="text-white/80">{between}</span>{" "}
              addresses in between is that wallet.
            </p>
            <div className="lp-rise mt-8 flex items-center justify-center gap-3 [animation-delay:540ms]">
              <Link prefetch={false} href="/app/keep" className="lp-pill">
                Launch app
              </Link>
              <Link
                prefetch={false}
                href="/app/trace"
                className="px-3 text-[0.82rem] text-white/60 hover:text-white"
              >
                Trace it yourself
              </Link>
            </div>
          </div>
        </section>

        {/* stats */}
        <section className="mx-auto max-w-4xl px-5 pt-16 pb-36">
          <Reveal delay={120}>
            <Stats />
          </Reveal>
        </section>

        {/* what it does */}
        <Section
          id="what"
          label="What Underpass does"
          title="Earn. Keep. Spend."
          sub="Each step below happened on mainnet. Open any of them and check it yourself."
          align="left"
        >
          <div className="grid gap-4 md:grid-cols-3">
            <Feature
              icon={<IconChain />}
              label="Earn it where everyone looks"
              body="Clients pay your BNB Chain wallet. It is public, and it can stay that way."
              delay={0}
            >
              <EarnProof />
            </Feature>
            <Feature
              icon={<IconCrowd />}
              label="Keep it where no one can"
              body="Underpass puts it in Privacy Pools, waits for the crowd, and lands it in your shielded Zcash."
              delay={120}
            >
              <KeepProof />
            </Feature>
            <Feature
              icon={<IconShield />}
              label="Spend it without a trail"
              body={
                <>
                  Pay people on BNB Chain from shielded ZEC. No explorer shows who paid, or the
                  others you paid.{" "}
                  <Link
                    prefetch={false}
                    href="/replay#analyst"
                    className="underline underline-offset-2 hover:text-white"
                  >
                    What an analyst could still work out
                  </Link>
                </>
              }
              delay={240}
            >
              <SpendProof />
            </Feature>
          </div>
        </Section>

        {/* how it works */}
        <Section
          id="how"
          label="How it works"
          title="Under, across, and out."
          sub="Four steps from your BNB wallet to your shielded Zcash. Your wallet signs to unlock and to deposit; your browser runs the rest."
        >
          <How />
        </Section>

        {/* the app */}
        <Section
          id="app"
          label="The app"
          title="Everything happens in your browser."
          sub="No account, and no server that holds keys or funds."
        >
          <div className="grid items-center gap-12 md:grid-cols-[1.1fr_1fr] md:gap-16">
            <Reveal>
              <KeepCard />
            </Reveal>
            <Reveal delay={120}>
              <ul className="space-y-8">
                <Point icon={<IconKey />} title="Your keys stay with you">
                  One-time keys and records are encrypted with a key only your wallet&apos;s
                  signature unlocks.
                </Point>
                <Point icon={<IconLayers />} title="Nothing new to trust">
                  Contracts and public protocols do the work. No Underpass server holds keys or
                  funds; its small quote relay sees only your IP and the request.
                </Point>
                <Point icon={<IconReturn />} title="Always recoverable">
                  If a deposit is declined, ragequit returns it. Refunds can be swept to any
                  address.
                </Point>
              </ul>
            </Reveal>
          </div>
        </Section>

        {/* what each chain sees */}
        <Section
          id="ledgers"
          label="What each chain sees"
          title="Three ledgers. No single story."
          sub={`Each chain saw one piece of the ${RECEIPT.depositDay} transfer. None of them saw who sent what to whom.`}
        >
          <Reveal>
            <Fan />
          </Reveal>
          <ul className="mt-16 grid gap-8 sm:grid-cols-3">
            <Point icon={<IconChain />} title="BNB Chain">
              A deposit into a shared pool, then a relayer&apos;s withdrawal to a fresh address.
            </Point>
            <Point icon={<IconSwap />} title="NEAR Intents">
              A swap from a one-time address. The quote is confidential.
            </Point>
            <Point icon={<IconShield />} title="Zcash">
              A payout into a shielded address. The recipient isn&apos;t public.
            </Point>
          </ul>
        </Section>

        {/* built on */}
        <Section
          id="stack"
          label="Built on"
          title="Proven protocols. Nothing new to trust."
          sub="Underpass connects them in your browser. It adds no custody and no new contract."
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BUILT_ON.map(([name, by, role], i) => (
              <Reveal key={name} delay={i * 60}>
                <div className="lp-card flex h-full min-h-48 flex-col justify-between p-5">
                  <p className="text-[1.05rem] leading-snug tracking-tight">{role}</p>
                  <div className="mt-8 border-t border-white/[0.07] pt-4">
                    <p className="text-sm">{name}</p>
                    <p className="lp-sub text-xs">{by}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </Section>

        {/* privacy model */}
        <section id="privacy" className="relative scroll-mt-20 overflow-hidden px-5 py-36">
          <div
            aria-hidden
            className="pointer-events-none absolute top-1/3 left-1/2 h-24 w-[140vw] -translate-x-1/2 -rotate-[14deg] bg-[linear-gradient(90deg,transparent,rgb(255_122_46/0.35),rgb(255_220_190/0.25),transparent)] blur-3xl"
          />
          <div className="relative mx-auto max-w-5xl">
            <Reveal className="text-center">
              <p className="lp-label">Privacy model</p>
              <h2 className="lp-h mt-5 text-4xl sm:text-5xl">
                One link broken. The rest, disclosed.
              </h2>
              <p className="lp-sub mx-auto mt-4 max-w-md text-[0.95rem]">
                Privacy you can check, not a promise to take on faith.
              </p>
              <div className="mx-auto mt-12 w-fit">
                <ArchIcon />
              </div>
            </Reveal>
            <div className="mt-14 grid gap-8 sm:grid-cols-3">
              <Disclosure
                title="Hidden"
                items={[
                  "Which BNB wallet funds which Zcash wallet",
                  "On any explorer: which Zcash wallet paid someone, and who else it paid",
                  "What your Zcash wallet holds",
                ]}
              />
              <Disclosure
                title="Public"
                items={[
                  "Your deposit and its amount on BNB Chain",
                  "The relayer's withdrawal to a one-time address",
                  "1Click's payout into the Zcash shielded pool, and its amount",
                  "Where each swap paid, on 1Click's public status page",
                  "When you spend: each payout, who got it, how much and when",
                ]}
              />
              <Disclosure
                title="Seen by services"
                items={[
                  "1Click: the one-time address and your shielded address",
                  "1Click's public status: the Zcash refund address a payer gives",
                  "RPC, ASP and host: your IP address",
                ]}
              />
            </div>
          </div>
        </section>

        {/* faq */}
        <section id="faq" className="mx-auto max-w-5xl scroll-mt-20 px-5 py-28">
          <div className="grid gap-10 md:grid-cols-[1fr_1.6fr]">
            <Reveal>
              <p className="lp-label">FAQ</p>
              <h2 className="lp-h mt-5 text-4xl">Everything you need to know.</h2>
              <p className="lp-sub mt-3 text-sm">Still curious? The code is open.</p>
            </Reveal>
            <Reveal delay={120} className="space-y-2.5">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group lp-card rounded-lg px-4 py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-sm">
                    {q}
                    <span className="text-white/50 transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="lp-sub mt-3 text-sm leading-relaxed">{a}</p>
                </details>
              ))}
            </Reveal>
          </div>
        </section>

        {/* closing call */}
        <section className="relative px-5 pt-20 pb-32 text-center">
          <Reveal>
            <div className="relative mx-auto grid size-24 place-items-center rounded-[1.6rem] border border-white/10 bg-gradient-to-b from-white/[0.08] to-white/[0.02] shadow-[0_0_80px_-10px_rgb(255_122_46/0.55)]">
              <LogoMark size={52} />
            </div>
            <h2 className="lp-h mx-auto mt-10 max-w-2xl text-4xl sm:text-5xl">
              <span className="block">Keep it where no one can.</span>
              <span className="block">Spend it without a trail.</span>
            </h2>
            <p className="lp-sub mx-auto mt-4 max-w-sm text-sm">
              {network.network === "mainnet"
                ? "Live on BNB Chain mainnet."
                : "Running on BNB Chain testnet."}{" "}
              Open source, no accounts.
            </p>
            <Link prefetch={false} href="/app/keep" className="lp-pill mt-8">
              Launch app
            </Link>
          </Reveal>
        </section>
      </main>
      <Footer />
    </div>
  );
}

function Nav() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 bg-gradient-to-b from-black/80 to-transparent backdrop-blur-[2px]">
      <nav className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
        <Link prefetch={false} href="/" aria-label="Underpass home">
          <Logo />
        </Link>
        <div className="hidden items-center gap-6 text-[0.82rem] text-white/60 md:flex">
          <a href="#how" className="hover:text-white">
            How it works
          </a>
          <a href="#privacy" className="hover:text-white">
            Privacy
          </a>
          <Link prefetch={false} href="/replay" className="hover:text-white">
            Find who paid
          </Link>
          <Link prefetch={false} href="/app/trace" className="hover:text-white">
            Trace
          </Link>
          <a href="#faq" className="hover:text-white">
            FAQ
          </a>
          <a href="/docs/" className="hover:text-white">
            Docs
          </a>
        </div>
        <Link
          prefetch={false}
          href="/app/keep"
          className="text-[0.82rem] font-medium hover:text-white/70"
        >
          Launch app
        </Link>
      </nav>
      {/* Phones: the pages a visitor checks without a wallet, under the bar. */}
      <nav
        aria-label="Check it"
        className="mx-auto -mt-2 flex max-w-5xl gap-5 px-5 pb-3 text-[0.78rem] text-white/70 md:hidden"
      >
        <Link prefetch={false} href="/replay" className="hover:text-white">
          Find who paid
        </Link>
        <Link prefetch={false} href="/app/trace" className="hover:text-white">
          Trace
        </Link>
        <a href="/docs/" className="hover:text-white">
          Docs
        </a>
      </nav>
    </header>
  );
}

function Section({
  id,
  label,
  title,
  sub,
  align = "center",
  children,
}: {
  id: string;
  label: string;
  title: string;
  sub: string;
  align?: "center" | "left";
  children: ReactNode;
}) {
  const c = align === "center";
  return (
    <section id={id} className="mx-auto max-w-5xl scroll-mt-20 px-5 py-28">
      <Reveal className={c ? "text-center" : ""}>
        <p className="lp-label">{label}</p>
        <h2 className="lp-h mt-5 text-4xl sm:text-5xl">{title}</h2>
        <p className={`lp-sub mt-4 max-w-md text-[0.95rem] ${c ? "mx-auto" : ""}`}>{sub}</p>
      </Reveal>
      <div className="mt-14">{children}</div>
    </section>
  );
}

function Feature({
  icon,
  label,
  body,
  delay,
  children,
}: {
  icon: ReactNode;
  label: string;
  body: ReactNode;
  delay: number;
  children: ReactNode;
}) {
  return (
    <Reveal delay={delay}>
      <div className="lp-card flex h-full flex-col overflow-hidden">
        <div className="relative grid h-48 place-items-center overflow-hidden border-b border-white/[0.06]">
          {children}
        </div>
        <div className="p-5">
          <p className="lp-mono flex items-center gap-2 text-[0.68rem] tracking-[0.08em] uppercase">
            {icon}
            {label}
          </p>
          <p className="lp-sub mt-2.5 text-sm leading-relaxed">{body}</p>
        </div>
      </div>
    </Reveal>
  );
}

function Point({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="list-none">
      <p className="flex items-center gap-2 text-[0.95rem] tracking-tight">
        <span className="text-white/70">{icon}</span>
        {title}
      </p>
      <p className="lp-sub mt-1.5 pl-6 text-sm leading-relaxed">{children}</p>
    </li>
  );
}

function Disclosure({ title, items }: { title: string; items: string[] }) {
  return (
    <Reveal>
      <p className="lp-mono text-[0.68rem] tracking-[0.08em] text-white/70 uppercase">{title}</p>
      <ul className="mt-3 space-y-2">
        {items.map((i) => (
          <li key={i} className="lp-sub text-sm leading-relaxed">
            {i}
          </li>
        ))}
      </ul>
    </Reveal>
  );
}

/* ---- card illustrations ---- */

function Chip({ children, tone }: { children: ReactNode; tone: "public" | "shield" }) {
  return (
    <span className="lp-mono inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-black/60 px-2.5 py-1 text-[0.7rem]">
      <span
        className={`size-1.5 rounded-full ${tone === "public" ? "bg-public-light" : "bg-shield-light"}`}
      />
      {children}
    </span>
  );
}

const proofLink = "underline decoration-white/25 underline-offset-2 hover:text-white";

function EarnProof() {
  return (
    <div className="flex flex-col items-center gap-3 px-6 text-center">
      <Chip tone="public">{RECEIPT.wallet}</Chip>
      <p className="lp-mono text-[0.7rem] leading-relaxed text-white/60">
        The owner&apos;s own BNB wallet. On {RECEIPT.depositDay},{" "}
        <a href={RECEIPT.depositUrl} className={proofLink} target="_blank" rel="noreferrer">
          {RECEIPT.depositBnb} BNB
        </a>{" "}
        left it for the pool.
      </p>
    </div>
  );
}

function KeepProof() {
  return (
    <div className="w-60">
      <div className="flex justify-between gap-1.5">
        {Array.from({ length: Math.min(RECEIPT.between, 10) }, (_, i) => (
          <span key={i} className="h-1.5 flex-1 rounded-full bg-[#ff7a2e]" />
        ))}
      </div>
      <p className="lp-mono mt-3 flex justify-between text-[0.7rem] text-white/60">
        <span>{RECEIPT.between} later deposits</span>
        <span>
          {RECEIPT.depositDay} → {RECEIPT.payoutDay}
        </span>
      </p>
      <p className="lp-h mt-4 flex items-center justify-center gap-2 text-xl">
        <a href={RECEIPT.payoutUrl} className={proofLink} target="_blank" rel="noreferrer">
          +{RECEIPT.payoutZec} ZEC
        </a>
        <Chip tone="shield">shielded</Chip>
      </p>
    </div>
  );
}

function SpendProof() {
  return (
    <div className="w-60">
      <ul className="lp-mono space-y-1.5 text-[0.72rem]">
        {RECEIPT.spends.map((x) => (
          <li key={x.url} className="flex justify-between border-b border-white/[0.07] pb-1.5">
            <span className="text-white/60">{x.who}</span>
            <a href={x.url} className={proofLink} target="_blank" rel="noreferrer">
              {x.amount}
            </a>
          </li>
        ))}
      </ul>
      <p className="lp-mono mt-3 text-center text-[0.68rem] text-white/50">
        {RECEIPT.spendDay}, from one NoirWallet payment, to the owner&apos;s own test accounts
      </p>
    </div>
  );
}

function KeepCard() {
  return (
    <div className="relative">
      <div
        aria-hidden
        className="absolute -inset-10 rounded-full bg-[radial-gradient(closest-side,rgb(255_122_46/0.18),transparent)] blur-2xl"
      />
      <div className="lp-card relative space-y-2 rounded-2xl p-3">
        <Leg label="From" chain="BNB Chain" amount={RECEIPT.depositBnb} unit="BNB" />
        <Leg label="To" chain="Zcash, shielded" amount={RECEIPT.payoutZec} unit="ZEC" />
        <div className="lp-mono space-y-1.5 px-2 pt-2 text-[0.7rem] text-white/55">
          <p className="flex justify-between">
            <span>On mainnet</span>
            <span>
              {RECEIPT.depositDay} → {RECEIPT.payoutDay}
            </span>
          </p>
          <p className="flex justify-between">
            <span>Route</span>
            <span>Privacy Pools → NEAR Intents</span>
          </p>
          <p className="flex justify-between">
            <span>Relayer fee</span>
            <span>
              <RelayerFee />
            </span>
          </p>
        </div>
        <Link
          prefetch={false}
          href="/app/keep"
          className="block rounded-xl bg-white py-3 text-center text-sm font-medium text-black hover:bg-white/85"
        >
          Keep in Zcash
        </Link>
      </div>
    </div>
  );
}

function Leg({
  label,
  chain,
  amount,
  unit,
}: {
  label: string;
  chain: string;
  amount: string;
  unit: string;
}) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-black/50 p-4">
      <div className="flex justify-between text-xs text-white/50">
        <span>{label}</span>
        <span>{chain}</span>
      </div>
      <p className="lp-h mt-2 flex items-baseline justify-between text-3xl">
        {amount}
        <span className="text-sm text-white/60">{unit}</span>
      </p>
    </div>
  );
}

/** Three fanned receipts, one per ledger: the Minta card fan, as what each chain records. */
function Fan() {
  const cards = [
    {
      chain: "BNB Chain",
      rows: [
        ["Deposit", `${RECEIPT.depositBnb} BNB`],
        ["From", RECEIPT.wallet],
      ],
      rot: "lg:left-[19%] lg:-rotate-[7deg] lg:translate-y-6",
    },
    {
      chain: "NEAR Intents",
      rows: [
        ["Swap", "BNB → ZEC"],
        ["From", "one-time address"],
      ],
      rot: "lg:left-1/2 lg:z-10 lg:-translate-y-2",
    },
    {
      chain: "Zcash",
      rows: [
        ["Note", "shielded"],
        ["To", "hidden"],
      ],
      rot: "lg:left-[81%] lg:rotate-[7deg] lg:translate-y-6",
    },
  ];
  return (
    // Stacked on phones, side by side on tablets, fanned on wide screens with room to spare.
    <div className="mx-auto grid max-w-xs gap-4 md:max-w-4xl md:grid-cols-3 lg:relative lg:block lg:h-80">
      {cards.map((c) => (
        <div
          key={c.chain}
          className={`rounded-2xl border border-white/10 bg-gradient-to-br from-[#1b1410] via-[#0b0908] to-black p-5 shadow-2xl shadow-black lg:absolute lg:top-0 lg:w-[16.5rem] lg:-translate-x-1/2 ${c.rot}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm">{c.chain}</span>
            <LogoMark size={20} />
          </div>
          <div className="lp-mono mt-10 space-y-2 text-[0.72rem]">
            {c.rows.map(([k, v]) => (
              <p key={k} className="flex justify-between border-t border-white/[0.07] pt-2">
                <span className="text-white/50">{k}</span>
                <span>{v}</span>
              </p>
            ))}
          </div>
          <div className="mt-6 h-8 rounded bg-[repeating-linear-gradient(90deg,rgb(255_255_255/0.5)_0_1px,transparent_1px_4px)] opacity-30" />
        </div>
      ))}
    </div>
  );
}

function ArchIcon() {
  return (
    <svg width="120" height="110" viewBox="0 0 120 110" fill="none" aria-hidden>
      <defs>
        <linearGradient id="lp-shield" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.05" />
        </linearGradient>
      </defs>
      <path
        d="M14 108 V56 A46 46 0 0 1 106 56 V108"
        stroke="url(#lp-shield)"
        strokeWidth="7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Footer() {
  const cols = [
    [
      "App",
      [
        ["Keep", "/app/keep"],
        ["Spend", "/app/send"],
        ["Activity", "/app/activity"],
        ["Withdraw", "/app/exit"],
        ["Settings", "/app/settings"],
      ],
    ],
    [
      "Learn",
      [
        ["How it works", "#how"],
        ["Find who paid", "/replay"],
        ["Trace it yourself", "/app/trace"],
        ["Privacy model", "/app/trace#privacy"],
        ["FAQ", "#faq"],
        ["Docs", "/docs/"],
      ],
    ],
    [
      "Links",
      [
        ["GitHub", "https://github.com/linoxbt/underpass"],
        ["NoirWallet", "https://zknoir.com"],
      ],
    ],
  ] as const;
  return (
    <footer className="border-t border-white/[0.07]">
      <div className="mx-auto grid max-w-5xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Logo />
          <p className="lp-sub mt-3 max-w-xs text-sm">
            Earn it where everyone looks. Keep it where no one can. Spend it without a trail.
          </p>
        </div>
        {cols.map(([title, links]) => (
          <div key={title}>
            <p className="text-xs text-white/80">{title}</p>
            <ul className="mt-3 space-y-2">
              {links.map(([name, href]) => (
                <li key={name}>
                  {/* App routes go through the router; anchors, the docs and other sites don't. */}
                  {href.startsWith("/app") || href === "/replay" ? (
                    <Link prefetch={false} href={href} className="lp-sub text-sm hover:text-white">
                      {name}
                    </Link>
                  ) : (
                    <a href={href} className="lp-sub text-sm hover:text-white">
                      {name}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto max-w-5xl px-5 pb-10 text-xs text-white/60">
        Built for the BNB Chain privacy hackathon · MIT · no custody, no accounts, no tracking
      </div>
    </footer>
  );
}

/* ---- small line icons ---- */

function I({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}
const IconCrowd = () => (
  <I d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0 0-6M21 20a6 6 0 0 0-4-5.6" />
);
const IconShield = () => <I d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />;
const IconKey = () => <I d="M15 7a4 4 0 1 1-3.9 4.9L4 19v-3h3v-3h3l1.1-1.1A4 4 0 0 1 15 7z" />;
const IconLayers = () => <I d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" />;
const IconReturn = () => <I d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-4" />;
const IconChain = () => <I d="M4 7h16M4 12h16M4 17h16" />;
const IconSwap = () => <I d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />;
