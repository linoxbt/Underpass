"use client";

import { useEffect, useRef } from "react";
import { MONO, useInView, useReducedMotion } from "./motion";

const GLYPHS = "Ⓩ0123456789abcdefu1BNBZEC".split("");
const SIZE = 14;
const pick = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)] ?? "0";

/** Falling characters behind the closing call. Runs on screen only; still under reduced motion. */
export function GlyphRain() {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();
  const inView = useInView(ref);
  const run = inView && !reduce;

  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    const box = c?.parentElement;
    if (!c || !ctx || !box) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = 0;
    let h = 0;
    let cols: { y: number; v: number; ch: string[] }[] = [];
    const draw = (dt: number) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = `${String(SIZE)}px ${MONO}`;
      cols.forEach((col, i) => {
        col.y += col.v * dt;
        if (col.y > h + SIZE * 6) col.y = -SIZE * 6;
        col.ch.forEach((g, j) => {
          const a = (1 - j / col.ch.length) * 0.55;
          ctx.fillStyle =
            j === 0 ? `rgba(247,147,26,${String(a)})` : `rgba(10,10,11,${String(a * 0.35)})`;
          ctx.fillText(g, i * 26 + 6, col.y - j * SIZE * 1.4);
        });
        if (dt > 0 && Math.random() < 0.01)
          col.ch[Math.floor(Math.random() * col.ch.length)] = pick();
      });
    };
    const resize = () => {
      const r = box.getBoundingClientRect();
      w = r.width;
      h = r.height;
      c.width = w * dpr;
      c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Array.from({ length: Math.ceil(w / 26) }, () => ({
        y: Math.random() * h,
        v: 10 + Math.random() * 22,
        ch: Array.from({ length: 6 }, pick),
      }));
      draw(0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);
    let raf = 0;
    if (run) {
      let last = performance.now();
      const frame = (now: number) => {
        draw(Math.min(0.1, (now - last) / 1000));
        last = now;
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [run]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="absolute inset-0 size-full [mask-image:radial-gradient(ellipse_at_center,transparent_22%,black_70%)]"
    />
  );
}
