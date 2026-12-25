"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MONO } from "./motion";

const label = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/**
 * The crowd: BNB deposits in the pool, running total by day, from evidence/chain/pool-history.json.
 * The two marks are the published run's deposit and withdrawal. Hover or arrow keys read a day.
 */
export function PoolChart({
  days,
  marks,
}: {
  days: readonly (readonly [string, number])[];
  marks: readonly { day: string; name: string }[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const uid = useId();
  const [W, setW] = useState(900);
  const [at, setAt] = useState(days.length - 1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setW(Math.max(300, Math.round(e.contentRect.width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = W < 500 ? 240 : 300;
  const pad = { l: 40, r: 12, t: 16, b: 30 };
  const last = days.length - 1;
  const top = Math.ceil((days[last]?.[1] ?? 1) / 25) * 25;
  const x = (i: number) => pad.l + (i / last) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const line = days
    .map(([, v], i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
    .join(" ");
  const area = `${line} L${String(x(last))},${String(y(0))} L${String(x(0))},${String(y(0))} Z`;
  const read = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * W;
    setAt(Math.max(0, Math.min(last, Math.round(((px - pad.l) / (W - pad.l - pad.r)) * last))));
  };
  const ticks = [0, 1, 2, 3, 4, 5].map((g) => (top / 5) * g);
  const names = (W < 500 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((f) => Math.round(f * last));
  const now = days[at];

  return (
    <div ref={box}>
      <div
        tabIndex={0}
        role="slider"
        aria-label="Deposits in the pool by day"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={at}
        aria-valuetext={now ? `${label(now[0])}: ${String(now[1])} deposits` : ""}
        onKeyDown={(e) => {
          const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (!step) return;
          e.preventDefault();
          setAt((v) => Math.max(0, Math.min(last, v + step)));
        }}
        className="rounded-lg"
      >
        <svg
          viewBox={`0 0 ${String(W)} ${String(H)}`}
          className="h-auto w-full"
          aria-hidden
          onPointerMove={(e) => read(e.clientX, e.currentTarget)}
        >
          <defs>
            <pattern id={`${uid}-dots`} width="5" height="5" patternUnits="userSpaceOnUse">
              <rect width="1.6" height="1.6" fill="#F7931A" opacity="0.55" />
            </pattern>
            <linearGradient id={`${uid}-fade`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fff" stopOpacity="0" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0.85" />
            </linearGradient>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#EFEFF1" />
              <text
                x={pad.l - 8}
                y={y(v) + 4}
                textAnchor="end"
                fontSize="10"
                fill="#6B6E76"
                fontFamily={MONO}
              >
                {v}
              </text>
            </g>
          ))}
          {names.map((i, k) => (
            <text
              key={i}
              x={x(i)}
              y={H - 10}
              textAnchor={k === names.length - 1 ? "end" : k === 0 ? "start" : "middle"}
              fontSize="10"
              fill="#6B6E76"
              fontFamily={MONO}
            >
              {label(days[i]?.[0] ?? "")}
            </text>
          ))}
          <path d={area} fill={`url(#${uid}-dots)`} />
          <path d={area} fill={`url(#${uid}-fade)`} />
          <path d={line} fill="none" stroke="#F7931A" strokeWidth="2" />
          {marks.map((m, k) => {
            const i = days.findIndex(([d]) => d === m.day);
            if (i < 0) return null;
            return (
              <g key={m.name}>
                <line
                  x1={x(i)}
                  x2={x(i)}
                  y1={pad.t}
                  y2={H - pad.b}
                  stroke="#A8540A"
                  strokeDasharray="4 4"
                  strokeOpacity="0.7"
                />
                <text
                  x={x(i) - 6}
                  y={H - pad.b - 24 + k * 14}
                  textAnchor="end"
                  fontSize="10"
                  fill="#A8540A"
                  fontFamily={MONO}
                  paintOrder="stroke"
                  stroke="#fff"
                  strokeWidth="3"
                >
                  {m.name}
                </text>
              </g>
            );
          })}
          {now && (
            <>
              <line
                x1={x(at)}
                x2={x(at)}
                y1={pad.t}
                y2={H - pad.b}
                stroke="#0A0A0B"
                strokeOpacity="0.35"
              />
              <circle
                cx={x(at)}
                cy={y(now[1])}
                r="5"
                fill="#fff"
                stroke="#0A0A0B"
                strokeWidth="2"
              />
            </>
          )}
        </svg>
      </div>
      {now && (
        <p className="num mt-3 text-sm text-dim">
          {label(now[0])} <span className="text-fg">{now[1]}</span> deposits
        </p>
      )}
    </div>
  );
}
