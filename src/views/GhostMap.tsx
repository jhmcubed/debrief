import { useEffect, useRef } from "react";
import type { Study } from "../analysis/study";
import { foeIndexAt } from "../recording/fight";
import { COLORS } from "../timeline/lanes";
import type { Timeline } from "../timeline/store";
import { SIDE } from "./fightLanes";

/** How far from the boss a tile can be and still be drawn (a walk in from the bank isn't the fight). */
const REACH = 30;

interface Track {
  /** the player's tile each tick, relative to where the boss was first seen; NaN where not known */
  x: Float32Array;
  y: Float32Array;
  boss: Study["main"];
  ox: number;
  oy: number;
}

/** A fight's path, relative to where its boss was first seen, so two kills (two instances, too) share one map. */
function track(s: Study): Track {
  const f = s.fight;
  let ox = NaN,
    oy = NaN;
  const boss = s.main;
  if (boss) {
    const i = Array.from(boss.seen).findIndex((v, k) => v && boss.x[k] !== 0);
    if (i >= 0) ((ox = boss.x[i]), (oy = boss.y[i]));
  }
  if (Number.isNaN(ox)) {
    const t = f.me.x.findIndex((v) => v !== 0);
    if (t >= 0) ((ox = f.me.x[t]), (oy = f.me.y[t]));
  }
  const x = new Float32Array(f.ticks).fill(NaN),
    y = new Float32Array(f.ticks).fill(NaN);
  for (let t = 0; t < f.ticks; t++) {
    if (f.me.x[t] === 0 && f.me.y[t] === 0) continue;
    const dx = f.me.x[t] - ox,
      dy = f.me.y[t] - oy;
    if (Math.abs(dx) <= REACH && Math.abs(dy) <= REACH) ((x[t] = dx), (y[t] = dy));
  }
  return { x, y, boss, ox, oy };
}

/**
 * Where each player stood, both fights on one map: the whole path faint, the last few ticks to the playhead bright,
 * where they are now as a square, and the boss where it is. Redrawn from the store, without React, as the lanes are.
 */
export function GhostMap({ a, b, toB, tl }: { a: Study; b: Study; toB: (t: number) => number; tl: Timeline }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const ta = track(a),
      tb = track(b);
    // the map's reach: every tile either stood on, and the bosses', with a tile to spare
    let lo = -4,
      hi = 4;
    for (const tr of [ta, tb])
      for (let t = 0; t < tr.x.length; t++)
        if (!Number.isNaN(tr.x[t])) {
          lo = Math.min(lo, tr.x[t], tr.y[t]);
          hi = Math.max(hi, tr.x[t], tr.y[t]);
        }
    lo -= 2;
    hi += 2;
    const draw = () => {
      const css = canvas.clientWidth || 280;
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(css * dpr)) {
        canvas.width = Math.round(css * dpr);
        canvas.height = Math.round(css * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, css, css);
      const cell = css / (hi - lo + 1);
      // (north up: the game's y grows northward)
      const px = (x: number) => (x - lo) * cell,
        py = (y: number) => (hi - y) * cell;
      ctx.strokeStyle = COLORS.rule;
      ctx.lineWidth = 1;
      for (let k = Math.ceil(lo / 5) * 5; k <= hi; k += 5) {
        ctx.beginPath();
        ctx.moveTo(px(k) + cell / 2, 0);
        ctx.lineTo(px(k) + cell / 2, css);
        ctx.moveTo(0, py(k) + cell / 2);
        ctx.lineTo(css, py(k) + cell / 2);
        ctx.stroke();
      }
      const tA = tl.get().t;
      const side = (tr: Track, at: number, color: string) => {
        const now = Math.max(0, Math.min(tr.x.length - 1, Math.floor(at)));
        const line = (a0: number, a1: number, alpha: number, width: number) => {
          ctx.strokeStyle = color;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = width;
          ctx.beginPath();
          let pen = false;
          for (let t = a0; t <= a1; t++) {
            if (Number.isNaN(tr.x[t])) {
              pen = false;
              continue;
            }
            const X = px(tr.x[t]) + cell / 2,
              Y = py(tr.y[t]) + cell / 2;
            if (pen) ctx.lineTo(X, Y);
            else ctx.moveTo(X, Y);
            pen = true;
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
        };
        line(0, tr.x.length - 1, 0.16, 1);
        line(Math.max(0, now - 10), now, 0.9, 2);
        if (!Number.isNaN(tr.x[now])) {
          ctx.fillStyle = color;
          ctx.fillRect(px(tr.x[now]) + 1, py(tr.y[now]) + 1, Math.max(2, cell - 2), Math.max(2, cell - 2));
        }
        const boss = tr.boss;
        const i = boss ? foeIndexAt(boss, now) : -1;
        if (boss && i >= 0 && boss.seen[i] && boss.x[i] !== 0) {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 2]);
          // (a boss's size isn't recorded: three tiles across, around its own, is Nex's and near enough for most)
          ctx.strokeRect(px(boss.x[i] - tr.ox) - cell, py(boss.y[i] - tr.oy) - cell, 3 * cell, 3 * cell);
          ctx.setLineDash([]);
        }
      };
      side(tb, toB(tA), SIDE.B);
      side(ta, tA, SIDE.A);
    };
    draw();
    const unsubscribe = tl.subscribe(draw);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(draw) : null;
    ro?.observe(canvas);
    return () => {
      unsubscribe();
      ro?.disconnect();
    };
  }, [a, b, toB, tl]);
  return (
    <section className="panel ghost" aria-label="where each player stood">
      <h3>where each stood</h3>
      <canvas ref={ref} className="ghost-map" role="img" aria-label="both fights' paths around the boss, at the playhead" />
      <p className="note">
        <span style={{ color: SIDE.A }}>■ A</span> <span style={{ color: SIDE.B }}>■ B</span> · each around where its boss was first seen; the
        dashed square is the boss
      </p>
    </section>
  );
}
