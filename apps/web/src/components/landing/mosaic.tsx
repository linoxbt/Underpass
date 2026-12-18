"use client";

import { useEffect, useRef } from "react";

/** The eclipse's colours, by angle, matching the CSS conic gradient in globals.css. */
const STOPS: [number, [number, number, number]][] = [
  [0, [186, 77, 20]],
  [0.12, [244, 156, 67]],
  [0.24, [140, 122, 60]],
  [0.38, [83, 174, 168]],
  [0.52, [34, 99, 98]],
  [0.66, [112, 82, 121]],
  [0.78, [193, 166, 204]],
  [1, [186, 77, 20]],
];

function colorAt(t: number): [number, number, number] {
  const u = ((t % 1) + 1) % 1;
  for (let i = 1; i < STOPS.length; i++) {
    const [b, cb] = STOPS[i] ?? [1, [0, 0, 0]];
    const [a, ca] = STOPS[i - 1] ?? [0, [0, 0, 0]];
    if (u <= b) {
      const k = (u - a) / (b - a);
      return [0, 1, 2].map((j) => Math.round((ca[j] ?? 0) + ((cb[j] ?? 0) - (ca[j] ?? 0)) * k)) as [
        number,
        number,
        number,
      ];
    }
  }
  return STOPS[0]?.[1] ?? [0, 0, 0];
}

/**
 * The eclipse seen through a pixel mosaic: square cells light up where the ring passes,
 * each one flickering in and out like a redacted image resolving. Canvas, ~12 fps, and a
 * single still frame for reduced motion.
 */
export function Mosaic({
  cx = 0.5,
  cy = 0.42,
  className,
}: {
  /** Ring centre, as fractions of the canvas box. */
  cx?: number;
  cy?: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let cell = 64;
    let seeds: number[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cell = Math.max(36, Math.round(Math.min(w, 1400) / 22));
      const n = Math.ceil(w / cell) * Math.ceil(h / cell);
      seeds = Array.from({ length: n }, () => Math.random());
    };

    let raf = 0;
    let last = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 85 && !still) return;
      last = now;
      const t = now / 1000;
      ctx.clearRect(0, 0, w, h);
      const R = Math.min(w * 0.34, h * 0.52);
      const ox = w * cx;
      const oy = h * cy;
      const cols = Math.ceil(w / cell);
      const spin = t / 60; // one turn a minute, like the CSS ring
      for (let i = 0; i < seeds.length; i++) {
        const x = (i % cols) * cell;
        const y = Math.floor(i / cols) * cell;
        const dx = x + cell / 2 - ox;
        const dy = y + cell / 2 - oy;
        const r = Math.hypot(dx, dy) / R;
        const ring = Math.exp(-(((r - 1) / 0.2) ** 2));
        if (ring < 0.06) continue;
        const seed = seeds[i] ?? 0;
        // Each cell breathes on its own slow clock; about half are dark at any moment.
        const pulse = 0.5 + 0.5 * Math.sin(t * (0.35 + seed * 0.6) + seed * 40);
        const on = Math.max(0, pulse - 0.45) / 0.55;
        const a = Math.round(ring * on * 6) / 6; // quantised, so cells step rather than fade
        if (a <= 0) continue;
        const angle = Math.atan2(dy, dx) / (2 * Math.PI) + 0.25 + spin;
        const [cr, cg, cb] = colorAt(angle);
        ctx.fillStyle = `rgba(${String(cr)},${String(cg)},${String(cb)},${String(a * 0.42)})`;
        ctx.fillRect(x, y, cell, cell);
      }
      if (still) cancelAnimationFrame(raf);
    };

    resize();
    raf = requestAnimationFrame(draw);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [cx, cy]);

  return <canvas ref={ref} aria-hidden className={className} />;
}
