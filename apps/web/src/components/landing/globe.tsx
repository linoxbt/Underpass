"use client";

import { useEffect, useRef, useState } from "react";
import { useInView, useMedia, useReducedMotion } from "./motion";

/** One public step of the published Keep run, as the hero draws it. */
export type GlobeStop = {
  label: string;
  amount: string;
  unit: string;
  day: string;
  /** Where the money went, in words: "wallet → pool". */
  route: string;
  url: string;
  /** True when the money goes into the pool rather than out of it. */
  into?: boolean;
};

const SPOTS = [
  { x: 0.14, y: 0.3, mx: 0.22, my: 0.16 },
  { x: 0.89, y: 0.46, mx: 0.78, my: 0.42 },
  { x: 0.78, y: 0.14, mx: 0.68, my: 0.05 },
] as const;

// Points on a sphere, on a latitude and longitude lattice.
const PTS: [number, number, number][] = [];
for (let lat = -78; lat <= 78; lat += 6) {
  const la = (lat * Math.PI) / 180;
  const step = 6 / Math.max(0.25, Math.cos(la));
  for (let lon = 0; lon < 360; lon += step) {
    const lo = (lon * Math.PI) / 180;
    PTS.push([Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo)]);
  }
}

/**
 * The hero: a dotted globe with the pool on it, and the three public ends of a real run around
 * it. The arcs run only while they are on screen, and not at all under reduced motion, where
 * one still frame is drawn.
 */
export function Globe({ stops }: { stops: readonly GlobeStop[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();
  const inView = useInView(wrap);
  const narrow = useMedia("(max-width: 639px)");
  const animate = inView && !reduce;
  const [active, setActive] = useState(0);
  const time = useRef(0);

  useEffect(() => {
    if (!animate) return;
    const id = setInterval(() => setActive((a) => (a + 1) % stops.length), 3200);
    return () => clearInterval(id);
  }, [animate, stops.length]);

  useEffect(() => {
    const el = wrap.current;
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!el || !c || !ctx) return;
    let w = 0;
    let h = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      const R = Math.min(w, h) * (narrow ? 0.38 : 0.34);
      const cx = w * 0.52;
      const cy = h * 0.46;
      const [cr, sr] = [Math.cos(t * 0.12), Math.sin(t * 0.12)];
      const [ct, st] = [Math.cos(0.38), Math.sin(0.38)];

      ctx.strokeStyle = "rgba(10,10,11,0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(cx, cy, R * 1.45, R * 0.42, -0.12, 0, Math.PI * 2);
      ctx.stroke();

      // The far side is faint grey; the near side is orange and brightens toward the viewer.
      for (const [x0, y0, z0] of PTS) {
        const z1 = x0 * sr + z0 * cr;
        const z2 = y0 * st + z1 * ct;
        const x = cx + (x0 * cr - z0 * sr) * R;
        const y = cy - (y0 * ct - z1 * st) * R;
        if (z2 < 0) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = "rgba(10,10,11,0.06)";
          ctx.fillRect(x, y, 1.2, 1.2);
        } else {
          const s = 1.2 + z2 * 1.3;
          ctx.globalAlpha = 0.18 + z2 * 0.62;
          ctx.fillStyle = "#F7931A";
          ctx.fillRect(x - s / 2, y - s / 2, s, s);
        }
      }
      ctx.globalAlpha = 1;

      // The pool, on the front of the globe.
      const vx = cx + R * 0.12;
      const vy = cy + R * 0.18;
      ctx.fillStyle = "#0A0A0B";
      ctx.beginPath();
      ctx.arc(vx, vy, 5, 0, Math.PI * 2);
      ctx.fill();
      const pulse = (t * 0.8) % 1;
      ctx.strokeStyle = "rgba(247,147,26,0.55)";
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 1 - pulse;
      ctx.beginPath();
      ctx.arc(vx, vy, 6 + pulse * 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      stops.forEach((s, i) => {
        const p = SPOTS[i];
        if (!p) return;
        const tx = (narrow ? p.mx : p.x) * w;
        const ty = (narrow ? p.my : p.y) * h + 22;
        const mx = (vx + tx) / 2;
        const my = Math.min(vy, ty) - R * 0.55;
        const on = i === active;
        ctx.setLineDash([2, 5]);
        ctx.strokeStyle = on ? "rgba(247,147,26,0.9)" : "rgba(10,10,11,0.18)";
        ctx.lineWidth = on ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(vx, vy);
        ctx.quadraticCurveTo(mx, my, tx, ty);
        ctx.stroke();
        ctx.setLineDash([]);
        if (!on) return;
        const run = t === 0 ? 0.6 : (t * 0.55) % 1;
        const k = s.into ? 1 - run : run;
        ctx.fillStyle = "#F7931A";
        ctx.beginPath();
        ctx.arc(
          (1 - k) * (1 - k) * vx + 2 * (1 - k) * k * mx + k * k * tx,
          (1 - k) * (1 - k) * vy + 2 * (1 - k) * k * my + k * k * ty,
          3.5,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      });

      // The crowd below: a dot field that rises and falls.
      for (let i = 0; i < Math.floor(w / 7); i++) {
        const x = i * 7 + 3;
        const base = Math.max(0, 1 - (Math.abs(x - cx) / (w * 0.5)) * 1.15);
        const n = Math.floor((Math.sin(i * 0.35 + t * 1.1) * 0.5 + 0.5) * 9 * base + base * 7);
        for (let j = 0; j < n; j++) {
          ctx.fillStyle = `rgba(247,147,26,${(0.08 + (j / 16) * 0.35 * base).toFixed(3)})`;
          ctx.fillRect(x, h - 8 - j * 6, 2, 2);
        }
      }
    };

    const resize = () => {
      const r = el.getBoundingClientRect();
      w = r.width;
      h = r.height;
      c.width = w * dpr;
      c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(time.current);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    let raf = 0;
    if (animate) {
      let last = performance.now();
      const frame = (now: number) => {
        time.current += Math.min(0.1, (now - last) / 1000);
        last = now;
        draw(time.current);
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [animate, active, narrow, stops]);

  const stop = stops[active];
  return (
    <div ref={wrap} className="relative h-[380px] w-full sm:h-[540px]">
      <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden />
      {stops.map((s, i) => {
        const p = SPOTS[i];
        return (
          p && (
            <button
              key={s.label}
              type="button"
              aria-pressed={i === active}
              onClick={() => setActive(i)}
              className={`num absolute -translate-x-1/2 rounded-md border px-2 py-1 text-[10px] tracking-wider whitespace-nowrap uppercase transition ${
                i === active
                  ? "border-night bg-night text-white"
                  : "border-line bg-raised text-dim hover:border-line-strong"
              }`}
              style={{
                left: `${String((narrow ? p.mx : p.x) * 100)}%`,
                top: `${String((narrow ? p.my : p.y) * 100)}%`,
              }}
            >
              {s.label} <span className={i === active ? "text-accent" : ""}>{s.amount}</span>
            </button>
          )
        );
      })}
      {stop && <StopCard key={stop.label} stop={stop} still={reduce} />}
    </div>
  );
}

/** The step the arc is drawing, its amount counting up, linked to its transaction. */
function StopCard({ stop, still }: { stop: GlobeStop; still: boolean }) {
  const amount = Number(stop.amount);
  const digits = stop.amount.split(".")[1]?.length ?? 0;
  const [n, setN] = useState(0);
  useEffect(() => {
    if (still) return;
    const start = performance.now();
    let raf = requestAnimationFrame(function step(t: number) {
      const k = Math.min(1, (t - start) / 1300);
      setN(amount * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [amount, still]);
  const done = still || n >= amount;
  return (
    <a
      href={stop.url}
      target="_blank"
      rel="noreferrer"
      className="absolute bottom-4 left-0 w-56 rounded-xl border border-line bg-raised/95 p-3 shadow-float backdrop-blur transition hover:border-line-strong sm:bottom-10 sm:left-2 sm:w-64 sm:p-4"
    >
      <span className="flex items-center justify-between text-[11px]">
        <span className="flex items-center gap-1.5 text-dim">
          <span
            aria-hidden
            className={`size-1.5 rounded-full ${done ? "bg-ok" : "animate-pulse-dot bg-accent"}`}
          />
          {stop.label}
        </span>
        <span className="num text-faint">{stop.day}</span>
      </span>
      <span className="num mt-1.5 block text-2xl font-medium tracking-tight">
        <span aria-hidden>{(done ? amount : n).toFixed(digits)}</span>
        <span className="sr-only">{stop.amount}</span>
        <span className="ml-1 text-xs text-faint">{stop.unit}</span>
      </span>
      <span className="mt-1 block text-[11px] text-dim">{stop.route}</span>
      <span className="num mt-1 block text-[10px] text-accent-ink">Explorer ↗</span>
    </a>
  );
}
