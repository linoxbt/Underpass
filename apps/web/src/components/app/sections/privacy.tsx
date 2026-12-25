import { Badge, Card, CardTitle, SectionHead } from "@/components/app/ui";

const HIDDEN = ["The link between your wallets", "Zcash balance", "Zcash history", "Who paid"];
const PUBLIC = ["Deposits", "Withdrawals", "Payouts", "IP address, to services"];

export function PrivacySection() {
  return (
    <>
      <SectionHead id="privacy" title="Privacy" />
      <div className="grid gap-5 md:grid-cols-2">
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
    <Card>
      <CardTitle aside={<Badge tone={tone === "shield" ? "ok" : "muted"}>{items.length}</Badge>}>
        {label}
      </CardTitle>
      <ul className="divide-y divide-line">
        {items.map((i) => (
          <li key={i} className={`py-3 text-sm ${tone === "public" ? "text-dim" : ""}`}>
            {i}
          </li>
        ))}
      </ul>
    </Card>
  );
}
