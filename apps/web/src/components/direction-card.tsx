type Props = {
  title: string;
  route: string;
  steps: readonly string[];
  availableIn: string;
};

/** Placeholder for one bridge direction until its flow lands. */
export function DirectionCard({ title, route, steps, availableIn }: Props) {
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
