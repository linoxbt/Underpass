import { Card, SectionHead } from "@/components/app/ui";

const HIDDEN = ["The link between your wallets", "Zcash balance", "Zcash history", "Who paid"];
const PUBLIC = ["Deposits", "Withdrawals", "Payouts", "IP address, to services"];

export function PrivacySection() {
  return (
    <>
      <SectionHead id="privacy" title="Privacy" />
      <div className="grid gap-6 md:grid-cols-2">
        <Column tone="shield" label="Hidden" items={HIDDEN} />
        <Column tone="public" label="Public" items={PUBLIC} />
      </div>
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
