"use client";

import { WAIT_DEPOSITS } from "@underpass/core";

/** How many later deposits to wait for: one at a time, from one to ten. */
export function WaitChoice({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  const step = (label: string, sign: string, to: number, off: boolean) => (
    <button
      type="button"
      aria-label={label}
      disabled={disabled || off}
      onClick={() => onChange(to)}
      className="grid size-9 place-items-center rounded-full border border-line-strong text-[1rem] leading-none hover:border-fg disabled:opacity-35 disabled:hover:border-line-strong"
    >
      {sign}
    </button>
  );
  return (
    <span role="group" aria-label="Deposits" className="inline-flex items-center gap-2">
      {step("Fewer", "−", value - 1, value <= WAIT_DEPOSITS.min)}
      <span className="num min-w-6 text-center text-[1rem] font-medium" aria-live="polite">
        {value}
      </span>
      {step("More", "+", value + 1, value >= WAIT_DEPOSITS.max)}
    </span>
  );
}
