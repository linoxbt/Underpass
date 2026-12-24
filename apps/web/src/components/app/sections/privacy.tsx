import { Card, SectionHead } from "@/components/app/ui";

const HIDDEN = [
  "Which BSC wallet funds which Zcash wallet",
  "Your Zcash balance and history",
  "The swap on NEAR",
  "Who owns a note brought back from Zcash",
];
const PUBLIC = [
  "Your pool deposit",
  "The relayer's withdrawal",
  "The swap payout",
  "BNB Chain amounts",
  "Your IP, to the services you call",
  "Your IP and swap addresses, to the Underpass quote relay",
];

export function PrivacySection() {
  return (
    <>
      <SectionHead id="privacy" title="Privacy" />
      <div className="grid gap-6 md:grid-cols-2">
        <Column tone="shield" label="Hidden" items={HIDDEN} />
        <Column tone="public" label="Public" items={PUBLIC} />
      </div>
      <p className="mt-6 font-mono text-xs tracking-wider text-faint uppercase">
        ASP-checked · declined deposits can always ragequit
      </p>
    </>
  );
}

function Column({
  tone,
  label,
  items,
}: {
  tone: "shield" | "public";
  label: string;
  items: string[];
}) {
  return (
    <Card className="relative overflow-hidden">
      <div
        aria-hidden
        className={`absolute inset-0 -z-10 opacity-60 ${tone === "shield" ? "glow-shield" : "glow-public"}`}
      />
      <p className={`eyebrow ${tone === "shield" ? "text-shield-light" : "text-public-light"}`}>
        {label}
      </p>
      <ul className="mt-5 divide-y divide-line">
        {items.map((i) => (
          <li key={i} className={`py-3 ${tone === "public" ? "text-dim" : ""}`}>
            {i}
          </li>
        ))}
      </ul>
    </Card>
  );
}
