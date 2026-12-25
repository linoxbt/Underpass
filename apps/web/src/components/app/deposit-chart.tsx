"use client";

import { useState } from "react";

export type DayCount = { day: string; count: number };

const BAR = "#f7931a";

/**
 * Deposits per day. One series, so no legend; hover any day for its count. `compact` is drawn
 * for a narrow card, so its labels keep their size, and leaves the table to the Pool page.
 */
export function DepositChart({ data, compact = false }: { data: DayCount[]; compact?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = compact ? 380 : 720;
  const H = compact ? 170 : 200;
  const pad = { l: 28, r: 8, t: 12, b: 24 };
  const max = Math.max(1, ...data.map((d) => d.count));
  const ticks =
    max <= 4 ? Array.from({ length: max + 1 }, (_, i) => i) : [0, Math.round(max / 2), max];
  const slot = (W - pad.l - pad.r) / data.length;
  const bw = Math.max(2, slot - 2);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const h = hover !== null ? data[hover] : undefined;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${String(W)} ${String(H)}`}
        className="w-full"
        role="img"
        aria-label="Pool deposits per day, last 30 days"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-line" />
            <text
              x={pad.l - 8}
              y={y(t) + 4}
              textAnchor="end"
              className="fill-faint font-mono text-[10px]"
            >
              {t}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + i * slot + 1;
          const top = y(d.count);
          const bh = H - pad.b - top;
          return (
            <g key={d.day} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect
                x={pad.l + i * slot}
                y={pad.t}
                width={slot}
                height={H - pad.t - pad.b}
                fill="transparent"
              />
              {d.count > 0 && (
                <path
                  d={`M${String(x)},${String(H - pad.b)} V${String(top + Math.min(4, bh))} q0,-4 4,-4 H${String(x + bw - 4)} q4,0 4,4 V${String(H - pad.b)} Z`}
                  fill={BAR}
                  opacity={hover === null || hover === i ? 1 : 0.45}
                />
              )}
            </g>
          );
        })}
        <line
          x1={pad.l}
          x2={W - pad.r}
          y1={H - pad.b}
          y2={H - pad.b}
          className="stroke-line-strong"
        />
        {[0, Math.floor(data.length / 2), data.length - 1].map((i) => (
          <text
            key={i}
            x={i === data.length - 1 ? W - pad.r : pad.l + i * slot + slot / 2}
            y={H - 6}
            textAnchor={i === data.length - 1 ? "end" : "middle"}
            className="fill-faint font-mono text-[10px]"
          >
            {data[i]?.day.slice(5)}
          </text>
        ))}
      </svg>
      {h && hover !== null && (
        <div
          className="pointer-events-none absolute top-0 rounded-lg border border-line bg-raised px-3 py-2 text-xs shadow-float"
          style={{
            left: `${String(((pad.l + hover * slot + slot / 2) / W) * 100)}%`,
            transform: "translateX(-50%)",
          }}
        >
          <span className="block font-mono text-dim">{h.day}</span>
          <span className="block">
            {h.count} deposit{h.count === 1 ? "" : "s"}
          </span>
        </div>
      )}
      {!compact && (
        <details className="mt-3 text-sm text-dim">
          <summary className="cursor-pointer">Table</summary>
          <table className="mt-2 w-full font-mono text-xs">
            <thead>
              <tr className="text-left text-faint">
                <th className="py-1">Day</th>
                <th className="py-1 text-right">Deposits</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.day} className="border-t border-line">
                  <td className="py-1">{d.day}</td>
                  <td className="py-1 text-right">{d.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}
