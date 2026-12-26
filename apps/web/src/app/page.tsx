import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ANONYMITY_GATE_DEFAULTS as WAIT, STANDARD_WAIT } from "@underpass/core";
import Link from "next/link";
import type { ReactNode } from "react";
import { CodeCard, CopyChip } from "@/components/landing/code-card";
import { Globe, type GlobeStop } from "@/components/landing/globe";
import { GlyphRain } from "@/components/landing/glyph-rain";
import {
  BringBackDrawing,
  ChainDrawing,
  EyeDrawing,
  KeepDrawing,
  LockDrawing,
  SpendDrawing,
  TraceDrawing,
} from "@/components/landing/illustrations";
import { LiveStats } from "@/components/landing/live-stats";
import { PoolChart } from "@/components/landing/pool-chart";
import { Story, type StoryStep } from "@/components/landing/story";
import { Footer } from "@/components/site/footer";
import { Header, SiteLink } from "@/components/site/header";
import deposit from "../../../../evidence/chain/bridge-out/1-deposit.json";
import withdrawal from "../../../../evidence/chain/bridge-out/2-withdrawal.json";
import forward from "../../../../evidence/chain/bridge-out/3-forward.json";
import near from "../../../../evidence/chain/bridge-out/4-near.json";
import zcashPayout from "../../../../evidence/chain/bridge-out/5-zcash.json";
import payPeople from "../../../../evidence/chain/pay-people/payouts.json";
import history from "../../../../evidence/chain/pool-history.json";
import claims from "../../../../evidence/claims.json";

/* Every figure on this page is read from evidence/ or from the live pool: none is typed in. */
const c = claims.claims;
const head = c.bridge_out_unlinked;
if (head.value !== 0) throw new Error("the page assumes none of the addresses is the wallet");
const pathAddresses = head.unit.match(/of (\d+)/)?.[1] ?? "";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const bnb = (wei: string) => String(Number((Number(BigInt(wei) / 10n ** 9n) / 1e9).toFixed(5)));
const wallet = short(deposit.from);
const paidIn = deposit.value.replace(" BNB", "");
const withdrawn = bnb(withdrawal.withdrawnValueWei);
const landed = (Number(c.bridge_out_delivered.value) / 1e8).toFixed(8);
const nearUrl = `https://nearblocks.io/txns/${near.nearTxs[0]?.hash ?? ""}`;
const REPO = "https://github.com/linoxbt/underpass";

const STOPS: GlobeStop[] = [
  {
    label: "Deposit",
    amount: paidIn,
    unit: "BNB",
    day: day(deposit.time),
    route: `${wallet} → pool`,
    url: deposit.explorer,
    into: true,
  },
  {
    label: "Withdraw",
    amount: withdrawn,
    unit: "BNB",
    day: day(withdrawal.time),
    route: "pool → one-time address",
    url: withdrawal.explorer,
  },
  {
    label: "Payout",
    amount: landed,
    unit: "ZEC",
    day: day(zcashPayout.time),
    route: "swap → shielded Zcash",
    url: zcashPayout.explorer,
  },
];

const STEPS: StoryStep[] = [
  {
    title: "Deposit",
    note: "BNB Chain",
    text: "Your BNB goes into a shared pool, next to everyone else's deposits. This step is public.",
    head: "Deposit",
    tag: day(deposit.time),
    figure: { value: paidIn, unit: "BNB", caption: "Privacy Pools v2" },
    rows: [
      { k: "From", v: wallet, url: `https://bscscan.com/address/${deposit.from}` },
      { k: "Pool before", v: `${String(c.bridge_out_crowd_at_deposit.value)} deposits` },
    ],
    link: { label: "BscScan", url: deposit.explorer },
  },
  {
    title: "Wait",
    note: `${String(WAIT.minLaterDeposits)} deposits + ${String(WAIT.minAgeSeconds / 3600)} h`,
    text: "More people deposit after you. The more there are, the harder it is to tell whose money leaves next.",
    head: "Wait",
    tag: `${day(deposit.time)} – ${day(withdrawal.time)}`,
    figure: {
      value: `+${String(c.bridge_out_deposits_between.value)}`,
      unit: "deposits",
      caption: "after yours",
    },
    rows: [
      { k: "Candidates", v: String(c.bridge_out_candidates.value) },
      { k: "Same size", v: String(c.bridge_out_same_size.value) },
      { k: "Early exit", v: "public", tone: "accent" },
    ],
  },
  {
    title: "Withdraw",
    note: "Relayer",
    text: "A relayer sends the money out to a new address, so your wallet never signs the way out. From there it is swapped for ZEC.",
    head: "Withdraw",
    tag: day(withdrawal.time),
    figure: { value: withdrawn, unit: "BNB", caption: "one-time address" },
    rows: [
      { k: "Sent by", v: "relayer" },
      { k: "Fee", v: `${bnb(withdrawal.relayFeeWei)} BNB` },
      { k: "Swap", v: "BNB → ZEC", url: forward.explorer },
      { k: "NEAR", v: "intents", url: nearUrl },
    ],
    link: { label: "BscScan", url: withdrawal.explorer },
  },
  {
    title: "Payout",
    note: "Zcash",
    text: "It arrives in your shielded Zcash wallet, where the chain hides the balance and the recipient.",
    head: "Payout",
    tag: day(zcashPayout.time),
    figure: { value: landed, unit: "ZEC", caption: "shielded", ok: true },
    rows: [
      { k: "Recipient", v: "hidden", tone: "ok" },
      { k: "Names the wallet", v: `0 / ${pathAddresses}`, tone: "ok" },
    ],
    link: { label: "Blockchair", url: zcashPayout.explorer },
  },
];

const CARDS = [
  {
    t: "Keep",
    d: "BNB → ZEC",
    s: "Move what you earned out of the wallet everyone can look up, and into your own shielded Zcash.",
    href: "/app/keep",
    art: <KeepDrawing />,
  },
  {
    t: "Spend",
    d: "ZEC → USDT, BNB",
    s: "Pay people on BNB Chain in the coins they use. One ZEC payment can cover a whole list.",
    href: "/app/send",
    art: <SpendDrawing />,
  },
  {
    t: "Bring back",
    d: "ZEC → BNB",
    s: "Need BNB again? Turn ZEC back into BNB through the same pool, then send it to a new address.",
    href: "/app/keep?dir=in",
    art: <BringBackDrawing />,
  },
  {
    t: "Trace",
    d: "Wallet → payout",
    s: "Look for the link yourself. Trace searches the public data the way a stranger would.",
    href: "/app/trace",
    art: <TraceDrawing />,
  },
];

const BUILT_ON = [
  "Privacy Pools v2",
  "0xbow relayer",
  "NEAR Intents",
  "NEAR private shard",
  "NoirWallet",
  "Zcash",
];

const SEEN = [
  {
    t: "Hidden",
    s: "What the chains do not show.",
    art: <LockDrawing />,
    items: ["The link between your wallets", "Who paid", "Your Zcash balance"],
    link: ["Trace", "/app/trace"],
  },
  {
    t: "Public",
    s: "Each step is on a public chain. What is missing is the line between them.",
    art: <ChainDrawing />,
    items: ["Deposits", "Withdrawals", "Swaps", "Payouts"],
    link: ["Replay", "/replay"],
  },
  {
    t: "Services see",
    s: "The services that move the money see part of it.",
    art: <EyeDrawing />,
    items: ["1Click: addresses", "0xbow, RPC, host: IP address"],
    link: ["Limits", `${REPO}#limits`],
  },
] as const;

const FAQ = [
  [
    "How long?",
    `Standard waits for ${String(STANDARD_WAIT.minLaterDeposits)} later deposit and ${String(STANDARD_WAIT.minAgeSeconds / 3600)} hours, at least. Full waits for ${String(WAIT.minLaterDeposits)} and ${String(WAIT.minAgeSeconds / 3600)}: the published run took ${day(deposit.time)} to ${day(zcashPayout.time)}.`,
    "/docs/privacy/anonymity-wait",
  ],
  ["Can I leave early?", "Yes. An early exit is public: it names your wallet.", "/docs/"],
  [
    "Who can link me?",
    "1Click sees the addresses it swaps between. The chains show each step, not the link.",
    `${REPO}#limits`,
  ],
  ["Who holds the money?", "Your keys, on your device. Back them up in Settings.", "/app/settings"],
  ["Audited?", "Underpass is not audited. Start small.", `${REPO}#limits`],
] as const;

/** The recorded output of the last `pnpm verify`, and the claim behind the headline number. */
const root = join(process.cwd(), "../..");
const verified = readFileSync(join(root, "evidence/verify.md"), "utf8");
const passed = verified.match(/^\d+ passed.*$/m)?.[0] ?? "";
const checks = verified
  .split("\n")
  .filter((l) => /^PASS {2}(bridge_out_|group_paid|pocket_wait)/.test(l))
  .map((l) => l.replace(/ \(from public data\)$/, "").replace(/^(PASS +\w+: .{0,56}\S*).*$/, "$1"))
  .slice(0, 13);
const claim = JSON.stringify(
  { value: head.value, unit: head.unit, command: head.command, status: head.status },
  null,
  2,
);

const Arrow = () => <span aria-hidden>→</span>;

/** Prerendered; only the globe, the pinned story, the live counts and the chart hydrate. */
export default function Landing() {
  return (
    <div className="flex min-h-dvh flex-col bg-base">
      <Header />
      <main>
        <Hero />
        <Story steps={STEPS} />
        <Moves />
        <Proof />
        <Verify />
        <Scenario />
        <Privacy />
        <Questions />
        <Closing />
      </main>
      <Footer />
    </div>
  );
}

function SectionHead({
  title,
  muted,
  text,
  link,
}: {
  title: string;
  muted: string;
  text: string;
  link?: readonly [string, string];
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-8">
      <div>
        <h2 className="h-section max-w-2xl">
          {title} <span className="text-faint">{muted}</span>
        </h2>
        <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-dim">{text}</p>
      </div>
      {link && (
        <SiteLink href={link[1]} className="link-accent text-sm">
          {link[0]} <Arrow />
        </SiteLink>
      )}
    </div>
  );
}

function Hero() {
  const trust = [
    ["◐", "Privacy Pools v2"],
    ["Ⓩ", "Shielded Zcash"],
    ["✓", "Mainnet receipts"],
    ["{}", "Open source, MIT"],
  ] as const;
  return (
    <section className="relative overflow-hidden">
      <div className="mx-auto grid max-w-[84rem] items-center gap-2 px-5 pt-10 pb-12 sm:gap-6 sm:pt-14 sm:pb-16 lg:grid-cols-[0.95fr_1.05fr] lg:pt-20">
        <div className="relative z-10 animate-rise">
          <Link
            prefetch={false}
            href="/replay"
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-accent-line bg-accent-wash py-1 pr-3 pl-1 text-[13px] text-accent-ink hover:border-accent"
          >
            <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-[#0a0a0b]">
              Replay
            </span>
            Find who paid <Arrow />
          </Link>
          <h1 className="h-display text-[42px] sm:text-[60px] lg:text-[68px] xl:text-[76px]">
            Keep it where <br className="hidden sm:block" />
            no one can.
          </h1>
          <p className="mt-5 max-w-[440px] text-[16px] leading-relaxed text-dim sm:mt-6 sm:text-[17px]">
            Get paid in BNB and hold it as shielded Zcash, with no link on chain to that wallet.
            When you need to pay someone, spend it from there.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-2">
            <Link prefetch={false} href="/app/keep" className="btn btn-primary">
              Open app
            </Link>
            <Link prefetch={false} href="/app/trace" className="link-accent px-4 py-2.5 text-sm">
              Trace <Arrow />
            </Link>
          </div>
          <ul className="mt-10 grid max-w-md grid-cols-1 gap-x-6 gap-y-3 text-sm min-[420px]:grid-cols-2 sm:mt-12">
            {trust.map(([icon, name]) => (
              <li key={name} className="flex items-center gap-2 text-dim">
                <span
                  aria-hidden
                  className="grid size-6 place-items-center rounded-md border border-line bg-raised font-mono text-[10px] text-fg"
                >
                  {icon}
                </span>
                {name}
              </li>
            ))}
          </ul>
        </div>
        <Globe stops={STOPS} />
      </div>
    </section>
  );
}

function Moves() {
  return (
    <section id="what" className="mx-auto max-w-[84rem] px-5 py-20 sm:py-28">
      <SectionHead
        title="Earn. Keep."
        muted="Spend."
        text="A BNB wallet shows its balance to anyone you give the address to. Underpass gives your earnings somewhere private to go."
        link={["Docs", "/docs/"]}
      />
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {CARDS.map((x, i) => (
          <Link
            key={x.t}
            prefetch={false}
            href={x.href}
            className="group relative flex flex-col items-center rounded-3xl bg-soft px-6 pt-6 pb-8 text-center transition hover:bg-soft-hover"
          >
            <span aria-hidden className="num absolute top-4 right-5 text-[11px] text-faint">
              #{i + 1}
            </span>
            <div className="h-44 w-full max-w-[300px] transition duration-500 group-hover:-translate-y-1">
              {x.art}
            </div>
            <h3 className="mt-2 text-lg font-medium tracking-tight">{x.t}</h3>
            <span aria-hidden className="my-4 h-px w-full max-w-[240px] bg-line-strong/70" />
            <p className="num text-sm text-dim">{x.d}</p>
            <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-dim">{x.s}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Proof() {
  const receipts = [
    ["Deposit", `${paidIn} BNB`, deposit.explorer],
    ["Withdraw", `${withdrawn} BNB`, withdrawal.explorer],
    ["Swap", "BNB → ZEC", forward.explorer],
    ["NEAR", "intents", nearUrl],
    ["Payout", `${landed} ZEC`, zcashPayout.explorer],
    ...payPeople.payouts.map(
      (x, i) => [`Test account ${String(i + 1)}`, x.amount, x.explorer] as const,
    ),
  ] as const;
  return (
    <section id="proof" className="border-y border-line bg-raised">
      <div className="mx-auto max-w-[84rem] px-5 py-20 sm:py-28">
        <h2 className="h-section max-w-3xl">
          The crowd. <span className="text-faint">Every deposit in the pool.</span>
        </h2>
        <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-dim">
          Your deposit hides among these. The pool is Privacy Pools v2, shared with everyone who
          uses it, and the counts below are read live. Each receipt opens on its own explorer.
        </p>
        <ul className="mt-10 flex flex-wrap gap-x-10 gap-y-3 text-sm font-medium text-fg/70">
          {BUILT_ON.map((n) => (
            <li key={n} className="flex items-center gap-2">
              <span aria-hidden className="size-1.5 rounded-full bg-accent" />
              {n}
            </li>
          ))}
        </ul>
        <LiveStats />
        <div className="mt-10">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs text-dim">
            <span className="flex items-center gap-2">
              <span aria-hidden className="h-0.5 w-4 bg-accent" /> BNB deposits
            </span>
            <span className="num">block {history.block.toLocaleString("en-US")}</span>
          </div>
          <PoolChart
            days={history.days as [string, number][]}
            marks={[
              { day: deposit.time.slice(0, 10), name: "Deposit" },
              { day: withdrawal.time.slice(0, 10), name: "Withdraw" },
            ]}
          />
        </div>
        <ul className="mt-12 grid gap-x-10 border-t border-line sm:grid-cols-2 lg:grid-cols-4">
          {receipts.map(([k, v, url]) => (
            <li key={k} className="border-b border-line">
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="group flex items-center justify-between gap-3 py-3.5 text-sm"
              >
                <span className="text-dim group-hover:text-fg">{k}</span>
                <span className="num">
                  {v}{" "}
                  <span aria-hidden className="text-accent-ink">
                    ↗
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Verify() {
  return (
    <section className="mx-auto grid max-w-[84rem] items-center gap-10 px-5 py-20 sm:gap-14 sm:py-28 lg:grid-cols-[0.9fr_1.1fr]">
      <div className="min-w-0">
        <h2 className="h-section">
          Check it <span className="text-faint">yourself.</span>
        </h2>
        <p className="mt-4 max-w-md text-[16px] leading-relaxed text-dim">
          You don&apos;t have to trust this page. One command rechecks the published results against
          public data, on your own computer.
        </p>
        <div className="mt-8">
          <CopyChip text={`git clone ${REPO} && cd underpass && pnpm i && pnpm verify`} />
        </div>
        <ul className="mt-6 space-y-2.5 text-sm">
          {["No wallet", "No key", passed].map((t) => (
            <li key={t} className="flex items-center gap-2.5">
              <span aria-hidden className="text-ok">
                ✓
              </span>{" "}
              {t}
            </li>
          ))}
        </ul>
        <SiteLink href={`${REPO}/tree/main/evidence`} className="link-accent mt-8 text-sm">
          Evidence <Arrow />
        </SiteLink>
      </div>
      <div className="min-w-0">
        <CodeCard
          source={`${REPO}/blob/main`}
          tabs={[
            {
              name: "pnpm verify",
              code: checks.join("\n"),
              file: "evidence/verify.md",
              result: passed,
            },
            {
              name: "Claim",
              code: claim,
              file: "evidence/claims.json",
              result: `bridge_out_unlinked · ${head.status}`,
            },
          ]}
        />
      </div>
    </section>
  );
}

function Scenario() {
  return (
    <section className="mx-auto max-w-[84rem] px-5 pb-20 sm:pb-28">
      <div className="card grid overflow-hidden rounded-3xl md:grid-cols-[1.25fr_1fr]">
        <div className="p-6 sm:p-10">
          <p className="tag">Freelancer</p>
          <p className="mt-5 max-w-xl text-xl leading-snug font-medium tracking-tight sm:text-[28px]">
            Paid in BNB. That wallet should not be their Zcash balance.
          </p>
          <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-dim">
            A client who pays that wallet can open it and see every other payment. With Underpass,
            what they earn moves on, and the chain does not show where.
          </p>
          <p className="mt-6 text-sm text-dim">
            Run of {day(deposit.time)} – {day(zcashPayout.time)}, on mainnet.
          </p>
          <Link prefetch={false} href="/app/keep" className="link-accent mt-6 text-sm">
            Keep <Arrow />
          </Link>
        </div>
        <div className="grid grid-cols-2 content-center gap-6 bg-soft p-6 sm:gap-8 sm:p-10">
          <p className="num col-span-2 flex items-center gap-2 text-sm font-medium">
            <span aria-hidden className="size-2 rounded-full bg-accent" /> {paidIn} BNB → {landed}{" "}
            ZEC
          </p>
          <div>
            <p className="num text-4xl font-medium tracking-tight whitespace-nowrap sm:text-5xl">
              {`0 / ${pathAddresses}`}
            </p>
            <p className="tag mt-2 text-[10px]">addresses naming the wallet</p>
          </div>
          <div>
            <p className="num text-4xl font-medium tracking-tight sm:text-5xl">
              {c.bridge_out_candidates.value}
            </p>
            <p className="tag mt-2 text-[10px]">possible deposits</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Privacy() {
  return (
    <section id="privacy" className="mx-auto max-w-[84rem] px-5 pb-20 sm:pb-28">
      <SectionHead
        title="What"
        muted="is seen."
        text="No privacy tool hides everything. This is what Underpass hides, and what it does not."
        link={["Limits", `${REPO}#limits`]}
      />
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {SEEN.map((x, i) => (
          <article
            key={x.t}
            className="relative flex flex-col items-center rounded-3xl bg-soft px-6 pt-6 pb-8 text-center"
          >
            <span aria-hidden className="num absolute top-4 right-5 text-[11px] text-faint">
              #{i + 1}
            </span>
            <div className="h-36 w-full max-w-[240px]">{x.art}</div>
            <h3 className="mt-2 text-lg font-medium tracking-tight">{x.t}</h3>
            <span aria-hidden className="my-4 h-px w-full max-w-[200px] bg-line-strong/70" />
            <p className="mb-3 max-w-xs text-[15px] leading-relaxed text-balance">{x.s}</p>
            <ul className="space-y-1 text-sm text-dim">
              {x.items.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            <SiteLink href={x.link[1]} className="link-accent mt-auto pt-4 text-sm">
              {x.link[0]} <Arrow />
            </SiteLink>
          </article>
        ))}
      </div>
    </section>
  );
}

function Questions() {
  return (
    <section className="mx-auto grid max-w-[84rem] gap-8 px-5 pb-20 sm:gap-12 sm:pb-28 lg:grid-cols-[0.8fr_1.2fr]">
      <div>
        <h2 className="h-section">
          Questions, <span className="text-faint">answered.</span>
        </h2>
        <p className="mt-4 max-w-sm text-[16px] leading-relaxed text-dim">
          Short answers here. The docs have the full ones, with the limits.
        </p>
        <SiteLink href="/docs/" className="link-accent mt-4 text-sm">
          Docs <Arrow />
        </SiteLink>
      </div>
      <div className="divide-y divide-line border-t border-line">
        {FAQ.map(([q, a, href], i) => (
          <details key={q} className="group py-5" open={i === 0}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
              {q}
              <span aria-hidden className="text-faint transition group-open:rotate-180">
                ⌄
              </span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-dim">
              {a}{" "}
              <SiteLink href={href} className="link text-fg">
                More
              </SiteLink>
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** The one sentence, over falling characters. */
function Closing(): ReactNode {
  return (
    <section className="relative h-[420px] overflow-hidden sm:h-[460px]">
      <GlyphRain />
      <div className="relative z-10 flex h-full flex-col items-center justify-center px-5 text-center">
        <h2 className="h-display max-w-4xl text-4xl text-balance sm:text-6xl">
          {claims.oneSentence}
        </h2>
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <Link prefetch={false} href="/app/keep" className="btn btn-primary">
            Open app
          </Link>
          <Link prefetch={false} href="/app/trace" className="btn bg-soft hover:bg-line">
            Trace
          </Link>
        </div>
      </div>
    </section>
  );
}
