import { Card, PageHead } from "@/components/app/ui";

const HIDDEN = [
  [
    "Which BSC wallet funds which Zcash wallet",
    "The pool breaks the link: the withdrawal could be any earlier deposit.",
  ],
  [
    "Your Zcash balance and history",
    "Payouts land in the shielded pool; bridge-in payments leave from it.",
  ],
  ["The swap on NEAR", "1Click runs with confidentiality on, so the swap is not public on NEAR."],
  [
    "Which wallet owns a bridge-in note",
    "A one-time address and one-time pool account receive and deposit it.",
  ],
];
const PUBLIC = [
  [
    "That your wallet used Privacy Pools",
    "Deposits are public by design. Only the withdrawal is unlinkable.",
  ],
  [
    "The relayer's withdrawal and the 1Click payout",
    "Both are public. By timing they pair with each other, but neither names you.",
  ],
  [
    "Amounts on BNB Chain",
    "Deposits and withdrawals show their value. Round amounts blend in better.",
  ],
  [
    "Your IP address",
    "Underpass is a static site; your browser talks to the RPC, ASP, relayer and 1Click directly.",
  ],
];

export default function PrivacyPage() {
  return (
    <>
      <PageHead
        eyebrow="Privacy model"
        title="Exactly what Underpass hides, and what it does not"
        lead="One promise, stated narrowly: nobody can tell which BSC wallet funds which Zcash wallet. Everything else is listed here, so you can decide."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="relative overflow-hidden">
          <div aria-hidden className="glow-shield absolute inset-0 -z-10 opacity-60" />
          <p className="eyebrow text-shield-light">Hidden</p>
          <ul className="mt-5 space-y-5">
            {HIDDEN.map(([k, v]) => (
              <li key={k}>
                <p className="font-display text-lg tracking-tight">{k}</p>
                <p className="mt-1 text-sm leading-relaxed text-dim">{v}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="relative overflow-hidden">
          <div aria-hidden className="glow-public absolute inset-0 -z-10 opacity-60" />
          <p className="eyebrow text-public-light">Public</p>
          <ul className="mt-5 space-y-5">
            {PUBLIC.map(([k, v]) => (
              <li key={k}>
                <p className="font-display text-lg tracking-tight">{k}</p>
                <p className="mt-1 text-sm leading-relaxed text-dim">{v}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card className="mt-6">
        <p className="eyebrow">Compliance</p>
        <p className="mt-3 max-w-3xl leading-relaxed text-dim">
          Privacy Pools only lets deposits that its Association Set Provider (ASP) approves into the
          private set. A declined deposit can always leave through a ragequit, back to the address
          that made it. Underpass is not a mixer for anyone: it is a way for people with clean funds
          to stop broadcasting which wallets are theirs.
        </p>
      </Card>
    </>
  );
}
