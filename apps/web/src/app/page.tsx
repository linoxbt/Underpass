import { ANONYMITY_GATE_DEFAULTS as WAIT, RELEASE_DELAY } from "@underpass/core";
import Link from "next/link";
import type { ReactNode } from "react";
import { HeroReceipt, LandingMenu, type ReceiptStep } from "@/components/landing/hero-receipt";
import { Reveal, SmoothScroll, StickyHeader, UpdatesBar } from "@/components/landing/motion";
import { Roll } from "@/components/landing/roll";
import { RelayerFee, RelayerFeeSentence } from "@/components/landing/pool-stats";
import { Stats } from "@/components/landing/stats";
import { Logo, LogoMark } from "@/components/logo";
import { between as span } from "@/lib/format";
import { network } from "@/lib/network";
import deposit from "../../../../evidence/chain/bridge-out/1-deposit.json";
import withdrawal from "../../../../evidence/chain/bridge-out/2-withdrawal.json";
import forward from "../../../../evidence/chain/bridge-out/3-forward.json";
import near from "../../../../evidence/chain/bridge-out/4-near.json";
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
      <Link prefetch={false} href="/replay#analyst" className="lp-link">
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
const bnb = (wei: string) => (Number(BigInt(wei) / 10n ** 9n) / 1e9).toFixed(5);
const nearTx = near.nearTxs[0]?.hash ?? "";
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

const STEPS: ReceiptStep[] = [
  {
    label: "Deposit",
    sub: `Into Privacy Pools, ${RECEIPT.depositDay}`,
    value: `${RECEIPT.depositBnb} BNB`,
    url: deposit.explorer,
  },
  {
    label: "Relayer withdraws",
    sub: `After ${String(RECEIPT.between)} more deposits, to a one-time address`,
    value: `${bnb(withdrawal.withdrawnValueWei)} BNB`,
    url: withdrawal.explorer,
  },
  {
    label: "Confidential swap",
    sub: "Forwarded to NEAR Intents, 5 seconds later",
    value: "BNB → ZEC",
    url: forward.explorer,
  },
  {
    label: "On NEAR",
    sub: "The swap ran as intents on intents.near",
    value: "intents",
    url: `https://nearblocks.io/txns/${nearTx}`,
  },
  {
    label: "Shielded payout",
    sub: `Into the Zcash shielded pool, ${RECEIPT.payoutDay}`,
    value: `${RECEIPT.payoutZec} ZEC`,
    url: zcashPayout.explorer,
  },
];

/** The marquee under the hero: every on-chain step of both mainnet runs, each one a link. */
const TICKER = [
  {
    t: "Deposit",
    s: `BNB Chain, ${RECEIPT.depositDay}`,
    v: `${RECEIPT.depositBnb} BNB`,
    u: deposit.explorer,
    c: "bg-lilac",
  },
  {
    t: "Later deposits",
    s: "Privacy Pools, before the exit",
    v: String(RECEIPT.between),
    u: withdrawal.explorer,
    c: "bg-lilac",
  },
  {
    t: "Relayer withdrawal",
    s: `To a one-time address, ${day(withdrawal.time)}`,
    v: `${bnb(withdrawal.withdrawnValueWei)} BNB`,
    u: withdrawal.explorer,
    c: "bg-peach",
  },
  {
    t: "Swap",
    s: "NEAR Intents, confidential",
    v: "BNB → ZEC",
    u: forward.explorer,
    c: "bg-peach",
  },
  {
    t: "Payout",
    s: `Zcash shielded pool, ${RECEIPT.payoutDay}`,
    v: `${RECEIPT.payoutZec} ZEC`,
    u: zcashPayout.explorer,
    c: "bg-lime",
  },
  ...RECEIPT.spends.map((x) => ({
    t: x.who,
    s: `Paid from shielded ZEC, ${RECEIPT.spendDay}`,
    v: x.amount,
    u: x.url,
    c: "bg-sky",
  })),
];

export default function Landing() {
  return (
    <div className="lp relative overflow-x-clip">
      {/* Without JavaScript nothing scrolls into view, so show every section at once. */}
      <noscript>
        <style>
          {".reveal,.reveal>*,.mm-line>span,.mm-pop{opacity:1!important;transform:none!important}"}
        </style>
      </noscript>
      <Nav />
      <main>
        {/* hero */}
        <section className="mx-auto grid max-w-[90rem] items-center gap-10 px-5 pt-6 pb-16 sm:px-8 grid-cols-[minmax(0,1fr)] lg:min-h-[calc(100svh-5.5rem)] lg:grid-cols-[1.08fr_0.92fr] lg:pb-20">
          <div>
            <h1 className="lp-h text-[clamp(3.6rem,15vw,6rem)] lg:text-[clamp(5rem,8.4vw,9rem)]">
              <span className="lp-line">
                <span style={{ ["--i" as string]: 0 }}>Keep it where</span>
              </span>
              <span className="lp-line">
                <span style={{ ["--i" as string]: 1 }}>no one can.</span>
              </span>
            </h1>
            <p
              className="lp-in mt-7 max-w-md text-[1.15rem] leading-snug text-dim sm:text-[1.3rem]"
              style={{ ["--i" as string]: 3 }}
            >
              Get paid in BNB and hold it as shielded Zcash that no one can connect to that wallet.
            </p>
            <div
              className="lp-in mt-9 flex flex-wrap items-center gap-3"
              style={{ ["--i" as string]: 4 }}
            >
              <Link prefetch={false} href="/app/keep" className="lp-pill">
                <Roll>Launch app</Roll>
              </Link>
              <Link prefetch={false} href="/app/trace" className="lp-pill-line">
                <Roll>Trace it yourself</Roll>
              </Link>
            </div>
          </div>
          <div>
            <HeroReceipt
              from={RECEIPT.wallet}
              amount={`${RECEIPT.depositBnb} BNB`}
              arrived={`${RECEIPT.payoutZec} ZEC, shielded`}
              days={`${RECEIPT.depositDay} to ${RECEIPT.payoutDay}`}
              steps={STEPS}
            />
          </div>
        </section>

        <Ticker />

        {/* earn, keep, spend */}
        <section id="what" className="mx-auto max-w-[90rem] scroll-mt-24 px-5 py-24 sm:px-8">
          <Reveal variant="head">
            <h2 className="lp-h text-[clamp(2.4rem,6vw,5.6rem)]">
              <span className="mm-line">
                <span>Earn. Keep. Spend.</span>
              </span>
            </h2>
            <p className="mt-5 max-w-3xl text-[1.15rem] leading-snug text-balance">
              Earn it where everyone looks. Keep it where no one can. Spend it without a trail.
            </p>
          </Reveal>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile
              tone="bg-lilac"
              title="Earn"
              body="Clients pay your BNB Chain wallet. It is public, and it can stay that way."
              art={<EarnArt />}
              cta={
                <a href={RECEIPT.depositUrl} className="lp-pill" target="_blank" rel="noreferrer">
                  <Roll>See the deposit</Roll>
                </a>
              }
              by="BNB Chain"
            />
            <Tile
              tone="bg-lime"
              title="Keep"
              body="Underpass puts it in Privacy Pools, waits for the crowd, and lands it in your shielded Zcash."
              art={<KeepArt />}
              cta={
                <Link prefetch={false} href="/app/keep" className="lp-pill">
                  <Roll>Open Keep</Roll>
                </Link>
              }
              by="Privacy Pools"
              delay={80}
            />
            <Tile
              tone="bg-sky"
              title="Spend"
              body="Pay people on BNB Chain from shielded ZEC. No explorer shows who paid, or the others you paid."
              art={<SpendArt />}
              cta={
                <Link prefetch={false} href="/app/send" className="lp-pill">
                  <Roll>Open Spend</Roll>
                </Link>
              }
              by="NoirWallet"
              delay={160}
            />
            <Tile
              tone="bg-peach"
              title="Trace"
              body="Try to link the wallet to the payout from public data alone. No wallet needed."
              art={<TraceArt />}
              cta={
                <Link prefetch={false} href="/app/trace" className="lp-pill">
                  <Roll>Trace it</Roll>
                </Link>
              }
              by="public explorers"
              delay={240}
            />
          </div>
          <p className="mt-6 max-w-2xl text-[0.9rem] leading-relaxed text-dim">
            The three payouts went to the owner&apos;s own test accounts.{" "}
            <Link prefetch={false} href="/replay#analyst" className="lp-link">
              What an analyst could still work out
            </Link>
          </p>
        </section>

        {/* how it works, on the ink band */}
        <section id="how" className="lp-dark scroll-mt-20 bg-ink text-white">
          <div className="mx-auto grid max-w-[90rem] gap-14 px-5 py-24 sm:px-8 lg:grid-cols-[1fr_1fr] lg:gap-20">
            <Reveal variant="head">
              <h2 className="lp-h text-[clamp(2.4rem,6vw,5.6rem)]">
                <span className="mm-line">
                  <span>Under, across, and out.</span>
                </span>
              </h2>
              <p className="lp-sub mt-5 max-w-lg text-[1.1rem] leading-snug">
                Four steps from your BNB wallet to your shielded Zcash. Your wallet signs to unlock
                and to deposit; your browser runs the rest.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link prefetch={false} href="/app/keep" className="lp-pill">
                  <Roll>Keep in Zcash</Roll>
                </Link>
                <Link prefetch={false} href="/app/keep?dir=in" className="lp-pill-line">
                  <Roll>Bring it back</Roll>
                </Link>
              </div>
              <div className="mt-16 border-t border-white/15 pt-10">
                <Stats />
              </div>
            </Reveal>
            <Reveal delay={120}>
              <ol className="rounded-[1.5rem] border border-white/15 p-3 sm:p-4">
                {HOW.map(([title, body, icon], i) => (
                  <li
                    key={title}
                    className="flex gap-5 rounded-2xl p-4 transition-colors hover:bg-white/[0.06] sm:p-5"
                  >
                    <span
                      className="mm-pop grid size-12 shrink-0 place-items-center rounded-xl bg-lime text-moss"
                      style={{ ["--i" as string]: i }}
                    >
                      {icon}
                    </span>
                    <span>
                      <span className="lp-h block text-[2rem]">
                        <span className="sr-only">Step {i + 1}: </span>
                        {title}
                      </span>
                      <span className="lp-sub mt-1.5 block text-[0.98rem] leading-relaxed">
                        {body}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="lp-sub mt-5 text-[0.9rem] leading-relaxed">
                Need it back on BNB Chain? Send ZEC from NoirWallet, and it lands as a private
                balance in the pool that you can withdraw to any address.
              </p>
            </Reveal>
          </div>
        </section>

        {/* the app */}
        <section id="app" className="mx-auto max-w-[90rem] scroll-mt-24 px-5 py-24 sm:px-8">
          <div className="grid items-center gap-14 lg:grid-cols-[1fr_1fr] lg:gap-20">
            <Reveal variant="head">
              <h2 className="lp-h text-[clamp(2.4rem,6vw,5.6rem)]">
                <span className="mm-line">
                  <span>Everything happens in your browser.</span>
                </span>
              </h2>
              <p className="mt-5 max-w-lg text-[1.15rem] leading-snug">
                No account, and no server that holds keys or funds.
              </p>
              <ul className="mt-10 grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
                <Point icon={<IconKey />} i={0} title="Your keys stay with you">
                  One-time keys and records are encrypted with a key only your wallet&apos;s
                  signature unlocks.
                </Point>
                <Point icon={<IconLayers />} i={1} title="Nothing new to trust">
                  Contracts and public protocols do the work. No Underpass server holds keys or
                  funds; its small quote relay sees only your IP and the request.
                </Point>
                <Point icon={<IconReturn />} i={2} title="Always recoverable">
                  If a deposit is declined, ragequit returns it. Refunds can be swept to any
                  address.
                </Point>
              </ul>
            </Reveal>
            <Reveal delay={120}>
              <KeepCard />
            </Reveal>
          </div>
        </section>

        {/* what each chain sees */}
        <section id="ledgers" className="mx-auto max-w-[90rem] scroll-mt-24 px-5 pb-24 sm:px-8">
          <Reveal variant="head">
            <h2 className="lp-h text-[clamp(2.4rem,6vw,5.6rem)]">
              <span className="mm-line">
                <span>Three ledgers. No single story.</span>
              </span>
            </h2>
            <p className="mt-5 max-w-2xl text-[1.15rem] leading-snug">
              Each chain saw one piece of the {RECEIPT.depositDay} transfer. None of them saw who
              sent what to whom.
            </p>
          </Reveal>
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {LEDGERS.map((l, i) => (
              <Reveal
                key={l.chain}
                variant={i === 0 ? "left" : i === LEDGERS.length - 1 ? "right" : "rise"}
                className="h-full"
              >
                <article className="cut h-full rounded-[1.25rem] bg-raised p-6 sm:p-7">
                  <span className="mm-pop grid size-11 place-items-center rounded-xl bg-ink text-lime">
                    {l.icon}
                  </span>
                  <h3 className="lp-h mt-6 text-[2.4rem]">{l.chain}</h3>
                  <p className="mt-2 text-[0.98rem] leading-relaxed text-dim">{l.saw}</p>
                  <dl className="mt-6 font-mono text-[0.8rem]">
                    {l.rows.map(([k, v]) => (
                      <div key={k} className="flex justify-between border-t border-line py-2.5">
                        <dt className="text-faint">{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </article>
              </Reveal>
            ))}
          </div>

          {/* built on */}
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {BUILT_ON.map(([name, by, role], i) => (
              <Reveal key={name} delay={300 + i * 80} className="h-full">
                <div className="flex h-full flex-col rounded-[1.25rem] bg-raised p-5">
                  <p className="lp-h text-[1.7rem]">{name}</p>
                  <p className="mt-1 text-[0.8rem] font-medium text-faint">{by}</p>
                  <p className="mt-4 text-[0.88rem] leading-snug text-dim">{role}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* privacy model: the one band in the slab's colours */}
        <section id="privacy" className="scroll-mt-20 px-3 sm:px-5">
          <div className="mx-auto max-w-[90rem] overflow-hidden rounded-[1.75rem] bg-[linear-gradient(118deg,#c56ff5_0%,#d873d6_30%,#f3655e_70%,#ff5c16_100%)] px-6 py-16 sm:px-12 sm:py-20">
            <Reveal variant="head">
              <h2 className="lp-h max-w-4xl text-[clamp(2.4rem,6.4vw,6.2rem)]">
                <span className="mm-line">
                  <span>One link broken. The rest, disclosed.</span>
                </span>
              </h2>
              <p className="mt-5 max-w-xl text-[1.15rem] leading-snug font-medium">
                Privacy you can check, not a promise to take on faith.
              </p>
            </Reveal>
            <div className="mt-12 grid gap-4 md:grid-cols-3">
              <Disclosure
                title="Hidden"
                delay={200}
                tone="bg-ink text-white"
                items={[
                  "Which BNB wallet funds which Zcash wallet",
                  "On any explorer: which Zcash wallet paid someone, and who else it paid",
                  "What your Zcash wallet holds",
                ]}
              />
              <Disclosure
                title="Public"
                delay={300}
                tone="bg-raised"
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
                delay={400}
                tone="bg-raised"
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
        <section id="faq" className="mx-auto max-w-[90rem] scroll-mt-24 px-5 py-24 sm:px-8">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
            <Reveal variant="head">
              <h2 className="lp-h text-[clamp(2.4rem,6vw,5.6rem)]">
                <span className="mm-line">
                  <span>Questions, answered.</span>
                </span>
              </h2>
              <p className="mt-5 text-[1.05rem]">
                Still curious?{" "}
                <a href="https://github.com/linoxbt/underpass" className="lp-link">
                  The code is open
                </a>
                .
              </p>
            </Reveal>
            <Reveal delay={120} className="space-y-3">
              {FAQ.map(([q, a]) => (
                <details key={q} className="lp-faq group rounded-[1.25rem] bg-raised px-6 py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-[1.1rem] font-medium">
                    {q}
                    <span
                      aria-hidden
                      className="lp-faq-mark grid size-9 shrink-0 place-items-center rounded-full bg-ink text-lg text-white group-open:rotate-45 group-hover:bg-plum"
                    >
                      +
                    </span>
                  </summary>
                  <p className="mt-4 max-w-2xl text-[0.98rem] leading-relaxed text-dim">{a}</p>
                </details>
              ))}
            </Reveal>
          </div>
        </section>

        {/* closing call */}
        <section className="px-3 pb-24 sm:px-5">
          <div className="lp-dark mx-auto flex max-w-[90rem] flex-col items-center rounded-[1.75rem] bg-ink px-6 py-20 text-center text-white sm:py-28">
            <LogoMark size={72} />
            <Reveal variant="head" className="flex flex-col items-center">
              <h2 className="lp-h mt-10 max-w-5xl text-[clamp(2.4rem,7vw,6.8rem)]">
                <span className="mm-line">
                  <span>Keep it where no one can.</span>
                </span>
                <span className="mm-line text-lime">
                  <span style={{ ["--i" as string]: 1 }}>Spend it without a trail.</span>
                </span>
              </h2>
              <p className="lp-sub mt-6 text-[1.05rem]">
                {network.network === "mainnet"
                  ? "Live on BNB Chain mainnet."
                  : "Running on BNB Chain testnet."}{" "}
                Open source, no accounts.
              </p>
              <div className="mt-9">
                <Link prefetch={false} href="/app/keep" className="lp-pill">
                  <Roll>Launch app</Roll>
                </Link>
              </div>
            </Reveal>
          </div>
        </section>
      </main>
      <Footer />
      <SmoothScroll />
      <UpdatesBar href="/app/trace">
        On mainnet: {RECEIPT.depositBnb} BNB kept as shielded ZEC. Trace it
      </UpdatesBar>
    </div>
  );
}

const MENU = [
  ["Keep", "/app/keep"],
  ["Spend", "/app/send"],
  ["Trace it yourself", "/app/trace"],
  ["Find who paid", "/replay"],
  ["How it works", "/#how"],
  ["Privacy model", "/#privacy"],
  ["Questions", "/#faq"],
  ["Docs", "/docs/"],
] as const;

function Nav() {
  return (
    <StickyHeader>
      <nav className="lp-drop mx-auto flex h-[5.5rem] max-w-[90rem] items-center justify-between gap-4 px-5 transition-[height] duration-500 ease-[var(--ease-glide)] group-data-[scrolled]/head:h-[4.5rem] sm:px-8">
        <Link prefetch={false} href="/" aria-label="Underpass home">
          <Logo size={34} />
        </Link>
        <div className="flex items-center gap-2.5">
          <Link
            prefetch={false}
            href="/app/trace"
            className="hidden rounded-full px-4 py-3 text-[0.95rem] font-medium transition-colors duration-300 hover:bg-ink/5 md:inline-block"
          >
            Trace
          </Link>
          <Link
            prefetch={false}
            href="/app/keep"
            className="lp-pill px-5 py-3 text-[0.95rem] whitespace-nowrap sm:px-6"
          >
            <Roll>Launch app</Roll>
          </Link>
          <LandingMenu>
            <ul>
              {MENU.map(([name, href]) => (
                <li key={name}>
                  {href.startsWith("/app") || href === "/replay" ? (
                    <Link
                      prefetch={false}
                      href={href}
                      className="lp-h block rounded-2xl px-3 py-2 text-[3rem] hover:text-lime"
                    >
                      {name}
                    </Link>
                  ) : (
                    <a
                      href={href}
                      className="lp-h block rounded-2xl px-3 py-2 text-[3rem] hover:text-lime"
                    >
                      {name}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </LandingMenu>
        </div>
      </nav>
    </StickyHeader>
  );
}

function Ticker() {
  const row = (hidden: boolean) =>
    TICKER.map((x, i) => (
      <li key={`${String(hidden)}-${String(i)}`} className="shrink-0">
        <a
          href={x.u}
          target="_blank"
          rel="noreferrer"
          tabIndex={hidden ? -1 : undefined}
          className="flex h-[5.25rem] items-center gap-4 rounded-full bg-raised py-3 pr-7 pl-3 transition-shadow duration-500 ease-[var(--ease-glide)] hover:shadow-[inset_0_0_0_1.5px_var(--color-ink)]"
        >
          <span className={`size-[3.25rem] shrink-0 rounded-full ${x.c}`} aria-hidden />
          <span>
            <span className="block text-[0.95rem] font-semibold">{x.t}</span>
            <span className="block text-[0.78rem] text-faint">{x.s}</span>
          </span>
          <span className="ml-3 font-mono text-[0.9rem] font-medium">{x.v}</span>
        </a>
      </li>
    ));
  return (
    <section aria-label="Every step on chain" className="lp-marquee-wrap overflow-hidden py-4">
      <div className="lp-marquee flex w-max gap-3">
        <ul className="flex gap-3">{row(false)}</ul>
        <ul className="flex gap-3" aria-hidden>
          {row(true)}
        </ul>
      </div>
    </section>
  );
}

function Tile({
  tone,
  title,
  body,
  art,
  cta,
  by,
  delay = 0,
}: {
  tone: string;
  title: string;
  body: string;
  art: ReactNode;
  cta: ReactNode;
  by: string;
  delay?: number;
}) {
  return (
    <Reveal variant="card" delay={delay} className="h-full">
      <article className={`flex h-full flex-col rounded-[1.25rem] p-6 ${tone}`}>
        <div className="grid h-56 place-items-center">{art}</div>
        <h3 className="lp-h mt-4 text-[3rem]">{title}</h3>
        <p className="mt-2 flex-1 text-[0.98rem] leading-snug">{body}</p>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-3 [&>a]:whitespace-nowrap">
          {cta}
          <span className="text-[0.72rem] leading-tight font-medium">On {by}</span>
        </div>
      </article>
    </Reveal>
  );
}

function Point({
  icon,
  title,
  i,
  children,
}: {
  icon: ReactNode;
  title: string;
  i: number;
  children: ReactNode;
}) {
  return (
    <li className="list-none rounded-[1.25rem] bg-raised p-5">
      <span
        className="mm-pop grid size-10 place-items-center rounded-xl bg-ink text-lime"
        style={{ ["--i" as string]: i }}
      >
        {icon}
      </span>
      <p className="mt-4 text-[1.05rem] font-semibold">{title}</p>
      <p className="mt-1.5 text-[0.92rem] leading-relaxed text-dim">{children}</p>
    </li>
  );
}

function Disclosure({
  title,
  tone,
  items,
  delay,
}: {
  title: string;
  tone: string;
  items: string[];
  delay: number;
}) {
  return (
    <Reveal delay={delay} className="h-full">
      <div className={`h-full rounded-[1.25rem] p-6 ${tone}`}>
        <h3 className="lp-h text-[2.2rem]">{title}</h3>
        <ul className="mt-4 space-y-2.5">
          {items.map((i) => (
            <li key={i} className="flex gap-2.5 text-[0.95rem] leading-snug">
              <span aria-hidden className="mt-[0.45em] size-1.5 shrink-0 rounded-full bg-current" />
              {i}
            </li>
          ))}
        </ul>
      </div>
    </Reveal>
  );
}

/* ---- tile drawings: flat shapes, each built from the receipt it stands for ---- */

function EarnArt() {
  return (
    <div className="w-full max-w-[15rem] rotate-[-4deg] rounded-[1.4rem] bg-ink p-5 text-white shadow-[0_24px_40px_-24px_rgb(61_6_95/0.9)]">
      <p className="text-[0.72rem] text-white/60">BNB Chain wallet</p>
      <p className="mt-1 font-mono text-[0.9rem]">{RECEIPT.wallet}</p>
      <p className="lp-h mt-6 text-[2.6rem] text-lilac">−{RECEIPT.depositBnb}</p>
      <p className="text-[0.72rem] text-white/60">
        BNB to the pool, in public, {RECEIPT.depositDay}
      </p>
    </div>
  );
}

/** The crowd: same-size notes in the pool, one of them yours, none of them marked. */
function KeepArt() {
  return (
    <div className="grid grid-cols-6 gap-2.5" aria-hidden>
      {Array.from({ length: 24 }, (_, i) => (
        <span key={i} className="size-7 rounded-full bg-moss/85" />
      ))}
    </div>
  );
}

function SpendArt() {
  return (
    <ul className="w-full max-w-[16.5rem] space-y-2" aria-hidden>
      {RECEIPT.spends.map((x, i) => (
        <li
          key={x.url}
          style={{ marginLeft: `${String(i * 14)}px` }}
          className="flex items-center justify-between gap-3 rounded-full bg-raised py-2 pr-4 pl-2 text-[0.78rem] shadow-[0_10px_20px_-14px_rgb(10_10_10/0.6)]"
        >
          <span className="flex items-center gap-2">
            <span className="size-6 rounded-full bg-ink" />
            {x.who}
          </span>
          <span className="font-mono">{x.amount}</span>
        </li>
      ))}
    </ul>
  );
}

function TraceArt() {
  return (
    <svg viewBox="0 0 200 160" className="h-44 w-auto" aria-hidden>
      <g fill="none" stroke="#0a0a0a" strokeWidth="2" strokeDasharray="6 7">
        <path d="M10 40 H190 M10 80 H190 M10 120 H190" opacity="0.35" />
      </g>
      <circle cx="96" cy="72" r="44" fill="#fff" stroke="#0a0a0a" strokeWidth="10" />
      <path d="M128 104 L170 146" stroke="#0a0a0a" strokeWidth="16" strokeLinecap="round" />
      <text x="96" y="80" textAnchor="middle" fontFamily="monospace" fontSize="19" fill="#0a0a0a">
        0 / {between}
      </text>
    </svg>
  );
}

function KeepCard() {
  return (
    <div className="relative mx-auto max-w-[30rem]">
      <div aria-hidden className="absolute -inset-4 -z-10 rotate-2 rounded-[2.2rem] bg-lime" />
      <div className="space-y-2 rounded-[1.75rem] bg-raised p-3 shadow-[0_30px_70px_-40px_rgb(1_51_48/0.7)]">
        <p className="lp-h px-3 pt-2 pb-1 text-[2.2rem]">Keep</p>
        <Leg label="From" chain="BNB Chain" amount={RECEIPT.depositBnb} unit="BNB" />
        <Leg label="To" chain="Zcash, shielded" amount={RECEIPT.payoutZec} unit="ZEC" />
        <dl className="space-y-1.5 px-3 pt-2 text-[0.8rem] text-dim">
          <div className="flex justify-between">
            <dt>On mainnet</dt>
            <dd className="font-mono">
              {RECEIPT.depositDay} → {RECEIPT.payoutDay}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt>Route</dt>
            <dd>Privacy Pools → NEAR Intents</dd>
          </div>
          <div className="flex justify-between">
            <dt>Relayer fee</dt>
            <dd className="font-mono">
              <RelayerFee />
            </dd>
          </div>
        </dl>
        <Link
          prefetch={false}
          href="/app/keep"
          className="mt-2 block rounded-full bg-ink py-4 text-center text-[1rem] font-medium text-white hover:bg-plum"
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
    <div className="rounded-[1.25rem] bg-paper p-4">
      <div className="flex justify-between text-[0.8rem] text-faint">
        <span>{label}</span>
        <span>{chain}</span>
      </div>
      <p className="mt-2 flex items-baseline justify-between">
        <span className="lp-h text-[2.6rem] tabular-nums">{amount}</span>
        <span className="text-[0.95rem] font-semibold">{unit}</span>
      </p>
    </div>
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
        ["Questions", "#faq"],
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
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-[90rem] gap-10 px-5 py-16 sm:px-8 md:grid-cols-[1.6fr_repeat(3,1fr)]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-[0.95rem] text-dim">
            Earn it where everyone looks. Keep it where no one can. Spend it without a trail.
          </p>
        </div>
        {cols.map(([title, links]) => (
          <div key={title}>
            <p className="text-[0.85rem] font-semibold">{title}</p>
            <ul className="mt-4 space-y-2.5">
              {links.map(([name, href]) => (
                <li key={name}>
                  {/* App routes go through the router; anchors, the docs and other sites don't. */}
                  {href.startsWith("/app") || href === "/replay" ? (
                    <Link
                      prefetch={false}
                      href={href}
                      className="text-[1.05rem] hover:underline hover:underline-offset-4"
                    >
                      {name}
                    </Link>
                  ) : (
                    <a
                      href={href}
                      className="text-[1.05rem] hover:underline hover:underline-offset-4"
                    >
                      {name}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto flex max-w-[90rem] flex-wrap justify-between gap-3 border-t border-line px-5 py-6 text-[0.8rem] text-faint sm:px-8">
        <span>Built for the BNB Chain privacy hackathon</span>
        <span>MIT licence. No custody, no accounts, no tracking.</span>
      </div>
    </footer>
  );
}

/* ---- line icons ---- */

function I({ d, size = "size-5" }: { d: string; size?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}
function IconShield() {
  return <I d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />;
}
function IconKey() {
  return <I d="M15 7a4 4 0 1 1-3.9 4.9L4 19v-3h3v-3h3l1.1-1.1A4 4 0 0 1 15 7z" />;
}
function IconLayers() {
  return <I d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" />;
}
function IconReturn() {
  return <I d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-4" />;
}
function IconChain() {
  return <I d="M4 7h16M4 12h16M4 17h16" />;
}
function IconSwap() {
  return <I d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />;
}

const LEDGERS = [
  {
    chain: "BNB Chain",
    saw: "A deposit into a shared pool, then a relayer's withdrawal to a fresh address.",
    icon: <IconChain />,
    rows: [
      ["Deposit", `${RECEIPT.depositBnb} BNB`],
      ["From", RECEIPT.wallet],
    ],
  },
  {
    chain: "NEAR Intents",
    saw: "A swap from a one-time address. The quote is confidential.",
    icon: <IconSwap />,
    rows: [
      ["Swap", "BNB → ZEC"],
      ["From", "one-time address"],
    ],
  },
  {
    chain: "Zcash",
    saw: "A payout into a shielded address. The recipient isn't public.",
    icon: <IconShield />,
    rows: [
      ["Note", "shielded"],
      ["To", "hidden"],
    ],
  },
] as const;

const HOW = [
  [
    "Deposit",
    "Your BNB goes into Privacy Pools on BNB Chain.",
    <I key="d" size="size-6" d="M12 4v13M6 11l6 6 6-6M5 21h14" />,
  ],
  [
    "Blend",
    `It waits for ${String(WAIT.minLaterDeposits)} more deposits and ${String(WAIT.minAgeSeconds / 3600)} hours, then ${span(RELEASE_DELAY.minSeconds, RELEASE_DELAY.maxSeconds)} more at random.`,
    <I
      key="b"
      size="size-6"
      d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0 0-6M21 20a6 6 0 0 0-4-5.6"
    />,
  ],
  [
    "Relay",
    "A relayer withdraws it to a one-time address.",
    <I key="r" size="size-6" d="M4 12h12M12 6l6 6-6 6M20 5v14" />,
  ],
  [
    "Arrive",
    "NEAR Intents swaps it and pays your shielded address.",
    <I key="a" size="size-6" d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2 2 4-4" />,
  ],
] as const;
