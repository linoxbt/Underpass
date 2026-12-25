import { ANONYMITY_GATE_DEFAULTS as WAIT } from "@underpass/core";
import Link from "next/link";
import type { ReactNode } from "react";
import { HeroReceipt, LandingMenu, type ReceiptStep } from "@/components/landing/hero-receipt";
import { Reveal, SmoothScroll, StickyHeader } from "@/components/landing/motion";
import { Roll } from "@/components/landing/roll";
import { Stats } from "@/components/landing/stats";
import { Logo, LogoMark } from "@/components/logo";
import deposit from "../../../../evidence/chain/bridge-out/1-deposit.json";
import withdrawal from "../../../../evidence/chain/bridge-out/2-withdrawal.json";
import forward from "../../../../evidence/chain/bridge-out/3-forward.json";
import near from "../../../../evidence/chain/bridge-out/4-near.json";
import zcashPayout from "../../../../evidence/chain/bridge-out/5-zcash.json";
import payPeople from "../../../../evidence/chain/pay-people/payouts.json";
import claims from "../../../../evidence/claims.json";

const BUILT_ON = [
  ["Privacy Pools v2", "0xbow"],
  ["Relayer", "0xbow"],
  ["1Click", "NEAR Intents"],
  ["Shielded pool", "Zcash"],
  ["NoirWallet", "Zcash"],
  ["Pool check", "0xbow"],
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
const bnb = (wei: string) => String(Number((Number(BigInt(wei) / 10n ** 9n) / 1e9).toFixed(5)));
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
  { label: "Deposit", value: `${RECEIPT.depositBnb} BNB`, url: deposit.explorer },
  {
    label: "Withdraw",
    value: `${bnb(withdrawal.withdrawnValueWei)} BNB`,
    url: withdrawal.explorer,
  },
  { label: "Swap", value: "BNB → ZEC", url: forward.explorer },
  { label: "NEAR", value: "intents", url: `https://nearblocks.io/txns/${nearTx}` },
  { label: "Payout", value: `${RECEIPT.payoutZec} ZEC`, url: zcashPayout.explorer },
];

/** The marquee under the hero: every on-chain step of both mainnet runs, each one a link. */
const TICKER = [
  { t: "Deposit", v: `${RECEIPT.depositBnb} BNB`, u: deposit.explorer, c: "bg-lilac" },
  { t: "Crowd", v: `+${String(RECEIPT.between)}`, u: withdrawal.explorer, c: "bg-lilac" },
  {
    t: "Withdraw",
    v: `${bnb(withdrawal.withdrawnValueWei)} BNB`,
    u: withdrawal.explorer,
    c: "bg-peach",
  },
  { t: "Swap", v: "BNB → ZEC", u: forward.explorer, c: "bg-peach" },
  { t: "Payout", v: `${RECEIPT.payoutZec} ZEC`, u: zcashPayout.explorer, c: "bg-lime" },
  ...RECEIPT.spends.map((x) => ({ t: x.who, v: x.amount, u: x.url, c: "bg-sky" })),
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
              Get paid in BNB. Keep it in Zcash.
            </p>
            <div
              className="lp-in mt-9 flex flex-wrap items-center gap-3"
              style={{ ["--i" as string]: 4 }}
            >
              <Link prefetch={false} href="/app/keep" className="lp-pill">
                <Roll>Launch app</Roll>
              </Link>
              <Link prefetch={false} href="/app/trace" className="lp-pill-line">
                <Roll>Trace</Roll>
              </Link>
            </div>
          </div>
          <div>
            <HeroReceipt
              from={RECEIPT.wallet}
              amount={`${RECEIPT.depositBnb} BNB`}
              arrived={`${RECEIPT.payoutZec} ZEC`}
              days={`${RECEIPT.depositDay} → ${RECEIPT.payoutDay}`}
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
          </Reveal>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile
              tone="bg-lilac"
              title="Earn"
              art={<EarnArt />}
              cta={
                <a href={RECEIPT.depositUrl} className="lp-pill" target="_blank" rel="noreferrer">
                  <Roll>Deposit</Roll>
                </a>
              }
            />
            <Tile
              tone="bg-lime"
              title="Keep"
              art={<KeepArt />}
              cta={
                <Link prefetch={false} href="/app/keep" className="lp-pill">
                  <Roll>Keep</Roll>
                </Link>
              }
              delay={80}
            />
            <Tile
              tone="bg-sky"
              title="Spend"
              art={<SpendArt />}
              cta={
                <Link prefetch={false} href="/app/send" className="lp-pill">
                  <Roll>Spend</Roll>
                </Link>
              }
              delay={160}
            />
            <Tile
              tone="bg-peach"
              title="Trace"
              art={<TraceArt />}
              cta={
                <Link prefetch={false} href="/app/trace" className="lp-pill">
                  <Roll>Trace</Roll>
                </Link>
              }
              delay={240}
            />
          </div>
        </section>

        {/* how it works, on the ink band */}
        <section id="how" className="lp-dark scroll-mt-20 bg-ink text-white">
          <div className="mx-auto grid max-w-[90rem] gap-14 px-5 py-24 sm:px-8 lg:grid-cols-[1fr_1fr] lg:gap-20">
            <Reveal variant="head">
              <h2 className="lp-h text-[clamp(2.4rem,6vw,5.6rem)]">
                <span className="mm-line">
                  <span>How it works.</span>
                </span>
              </h2>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link prefetch={false} href="/app/keep" className="lp-pill">
                  <Roll>Keep</Roll>
                </Link>
                <Link prefetch={false} href="/app/keep?dir=in" className="lp-pill-line">
                  <Roll>Bring back</Roll>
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
                    className="flex items-center gap-5 rounded-2xl p-4 transition-colors hover:bg-white/[0.06] sm:p-5"
                  >
                    <span
                      className="mm-pop grid size-12 shrink-0 place-items-center rounded-xl bg-lime text-moss"
                      style={{ ["--i" as string]: i }}
                    >
                      {icon}
                    </span>
                    <span className="lp-h flex-1 text-[2rem]">
                      <span className="sr-only">{i + 1}: </span>
                      {title}
                    </span>
                    <span className="lp-sub text-right font-mono text-[0.85rem]">{body}</span>
                  </li>
                ))}
              </ol>
            </Reveal>
          </div>
        </section>

        {/* what each chain sees */}
        <section id="ledgers" className="mx-auto max-w-[90rem] scroll-mt-24 px-5 py-24 sm:px-8">
          <Reveal variant="head">
            <h2 className="lp-h text-[clamp(2.4rem,6vw,5.6rem)]">
              <span className="mm-line">
                <span>What each chain sees.</span>
              </span>
            </h2>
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
            {BUILT_ON.map(([name, by], i) => (
              <Reveal key={name} delay={300 + i * 80} className="h-full">
                <div className="flex h-full flex-col rounded-[1.25rem] bg-raised p-5">
                  <p className="lp-h text-[1.7rem]">{name}</p>
                  <p className="mt-1 text-[0.8rem] font-medium text-faint">{by}</p>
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
                  <span>Privacy.</span>
                </span>
              </h2>
            </Reveal>
            <div className="mt-12 grid gap-4 md:grid-cols-3">
              <Disclosure
                title="Hidden"
                delay={200}
                tone="bg-ink text-white"
                items={["The link between your wallets", "Who paid", "Your Zcash balance"]}
              />
              <Disclosure
                title="Public"
                delay={300}
                tone="bg-raised"
                items={["Deposits", "Withdrawals", "Swaps", "Payouts"]}
              />
              <Disclosure
                title="Services see"
                delay={400}
                tone="bg-raised"
                items={["1Click: addresses", "0xbow, RPC, host: IP address"]}
              />
            </div>
          </div>
        </section>

        {/* closing call */}
        <section className="px-3 py-24 sm:px-5">
          <div className="lp-dark mx-auto flex max-w-[90rem] flex-col items-center rounded-[1.75rem] bg-ink px-6 py-20 text-center text-white sm:py-28">
            <LogoMark size={72} />
            <Reveal variant="head" className="flex flex-col items-center">
              <h2 className="lp-h mt-10 max-w-5xl text-[clamp(2.4rem,7vw,6.8rem)]">
                <span className="mm-line">
                  <span>Earn it where everyone looks.</span>
                </span>{" "}
                <span className="mm-line">
                  <span style={{ ["--i" as string]: 1 }}>Keep it where no one can.</span>
                </span>{" "}
                <span className="mm-line text-lime">
                  <span style={{ ["--i" as string]: 2 }}>Spend it without a trail.</span>
                </span>
              </h2>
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
    </div>
  );
}

const MENU = [
  ["Keep", "/app/keep"],
  ["Spend", "/app/send"],
  ["Trace", "/app/trace"],
  ["Replay", "/replay"],
  ["Privacy", "/#privacy"],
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
  art,
  cta,
  delay = 0,
}: {
  tone: string;
  title: string;
  art: ReactNode;
  cta: ReactNode;
  delay?: number;
}) {
  return (
    <Reveal variant="card" delay={delay} className="h-full">
      <article className={`flex h-full flex-col rounded-[1.25rem] p-6 ${tone}`}>
        <div className="grid h-56 place-items-center">{art}</div>
        <h3 className="lp-h mt-4 text-[3rem]">{title}</h3>
        <div className="mt-6">{cta}</div>
      </article>
    </Reveal>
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
      <p className="text-[0.72rem] text-white/60">Wallet</p>
      <p className="mt-1 font-mono text-[0.9rem]">{RECEIPT.wallet}</p>
      <p className="lp-h mt-6 text-[2.6rem] text-lilac">−{RECEIPT.depositBnb}</p>
      <p className="text-[0.72rem] text-white/60">BNB</p>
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
        ["Trace", "/app/trace"],
        ["Replay", "/replay"],
        ["Privacy", "/#privacy"],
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
function IconChain() {
  return <I d="M4 7h16M4 12h16M4 17h16" />;
}
function IconSwap() {
  return <I d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />;
}

const LEDGERS = [
  {
    chain: "BNB Chain",
    icon: <IconChain />,
    rows: [
      ["Deposit", `${RECEIPT.depositBnb} BNB`],
      ["From", RECEIPT.wallet],
    ],
  },
  {
    chain: "NEAR Intents",
    icon: <IconSwap />,
    rows: [
      ["Swap", "BNB → ZEC"],
      ["From", "one-time"],
    ],
  },
  {
    chain: "Zcash",
    icon: <IconShield />,
    rows: [
      ["Payout", `${RECEIPT.payoutZec} ZEC`],
      ["To", "hidden"],
    ],
  },
] as const;

const HOW = [
  ["Deposit", "BNB Chain", <I key="d" size="size-6" d="M12 4v13M6 11l6 6 6-6M5 21h14" />],
  [
    "Wait",
    `${String(WAIT.minLaterDeposits)} deposits + ${String(WAIT.minAgeSeconds / 3600)} h`,
    <I
      key="b"
      size="size-6"
      d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0 0-6M21 20a6 6 0 0 0-4-5.6"
    />,
  ],
  ["Withdraw", "Relayer", <I key="r" size="size-6" d="M4 12h12M12 6l6 6-6 6M20 5v14" />],
  [
    "Swap",
    "Zcash",
    <I key="a" size="size-6" d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2 2 4-4" />,
  ],
] as const;
