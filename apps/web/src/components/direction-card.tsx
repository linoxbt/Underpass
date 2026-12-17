type Props = {
  title: string;
  route: string;
  steps: readonly string[];
  availableIn: string;
  /** Why this direction can't run on the current network, if it can't. */
  blockedBy?: readonly string[];
};

/** Placeholder for one bridge direction until its flow lands. */
export function DirectionCard({ title, route, steps, availableIn, blockedBy = [] }: Props) {
  return (
    <section className="flex flex-col gap-4 rounded-md border border-line bg-panel p-5">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="font-mono text-xs text-muted">{route}</p>
      </div>
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-muted">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      {blockedBy.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-sm border border-amber-900/60 bg-amber-950/30 p-3 text-xs text-amber-300">
          {blockedBy.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
      <button
        type="button"
        disabled
        className="mt-auto cursor-not-allowed rounded-sm border border-line px-3 py-2 text-sm text-muted"
      >
        Available in {availableIn}
      </button>
    </section>
  );
}
