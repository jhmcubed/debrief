/**
 * Lanes: what a timeline shows, one strip each. A lane is a height, a label and a draw function over the stretch in
 * view; the timeline sizes its canvas, calls draw when the view or the size changes, and asks describe(t) for the
 * readout under the pointer. The kinds below (spans, marks, bars, a curve, states, rows) cover a fight's lanes and a
 * song's alike: nothing here knows what a unit is.
 */

export interface LaneView {
  from: number;
  to: number;
  /** css pixels */
  w: number;
  h: number;
  dpr: number;
  /** a time's x in css pixels */
  x(t: number): number;
  /** units per css pixel */
  upp: number;
}

export interface Lane {
  id: string;
  label: string;
  /** css pixels */
  height: number;
  draw(ctx: CanvasRenderingContext2D, v: LaneView): void;
  /** what this lane says at time t (the readout under the pointer), or null */
  describe?(t: number): string | null;
}

export const COLORS = {
  ink: "#ffffff",
  dim: "rgba(255,255,255,0.62)",
  faint: "rgba(255,255,255,0.28)",
  rule: "rgba(255,255,255,0.12)",
  lime: "#b9ff00",
  teal: "#0494aa",
  pink: "#ff69b4",
  red: "#ff4d4d",
  amber: "#ffb000",
  violet: "#a78bfa",
  sky: "#5ec8ff",
} as const;

export const FONT = "16px \"RuneScape Chat '07\", ui-monospace, monospace";

/**
 * The whole units in view, each with its x and width (to the next unit's x, so a view read through another clock, as
 * a warped lane's is, draws each unit as wide as it is there); a unit is at least a css pixel wide when drawn.
 */
function eachUnit(v: LaneView, fn: (u: number, x: number, w: number) => void, length = Infinity): void {
  const a = Math.max(0, Math.floor(v.from)),
    b = Math.min(length - 1, Math.ceil(v.to));
  for (let u = a, x = v.x(a); u <= b; u++) {
    const next = v.x(u + 1);
    fn(u, x, Math.max(1, next - x));
    x = next;
  }
}

export interface Span {
  from: number;
  to: number;
  label?: string;
  color?: string;
}

/** Stretches of time: a split, a phase, a prayer held. Labels are drawn where they fit. */
export function spanLane(o: { id: string; label: string; spans: Span[]; height?: number; color?: string; describe?: (t: number) => string | null }): Lane {
  return {
    id: o.id,
    label: o.label,
    height: o.height ?? 22,
    draw(ctx, v) {
      ctx.font = FONT;
      ctx.textBaseline = "middle";
      for (const s of o.spans) {
        if (s.to < v.from || s.from > v.to) continue;
        const x0 = Math.max(0, v.x(s.from)),
          x1 = Math.min(v.w, v.x(s.to + 1));
        const color = s.color ?? o.color ?? COLORS.teal;
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.28;
        ctx.fillRect(x0, 3, Math.max(1, x1 - x0), v.h - 6);
        ctx.globalAlpha = 1;
        ctx.fillRect(x0, 3, Math.max(1, x1 - x0), 2);
        if (s.label && x1 - x0 > 30) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(x0, 0, x1 - x0, v.h);
          ctx.clip();
          ctx.fillStyle = COLORS.ink;
          ctx.fillText(s.label, x0 + 4, v.h / 2 + 1);
          ctx.restore();
        }
      }
    },
    describe:
      o.describe ??
      ((t) => {
        const s = o.spans.find((x) => t >= x.from && t < x.to + 1);
        return s?.label ?? null;
      }),
  };
}

export interface Mark {
  t: number;
  color?: string;
  /** 0..1: how tall the mark stands */
  weight?: number;
  label?: string;
}

/** Moments: an attack, a boss's move, a click. Each a block one unit wide (at least a pixel). */
export function markLane(o: { id: string; label: string; marks: Mark[]; height?: number; color?: string; describe?: (t: number) => string | null }): Lane {
  const sorted = [...o.marks].sort((a, b) => a.t - b.t);
  return {
    id: o.id,
    label: o.label,
    height: o.height ?? 22,
    draw(ctx, v) {
      const uw = Math.max(1, Math.min(6, 1 / v.upp - 1));
      for (const m of sorted) {
        if (m.t < v.from - 1 || m.t > v.to + 1) continue;
        const h = (v.h - 6) * (m.weight ?? 1);
        ctx.fillStyle = m.color ?? o.color ?? COLORS.lime;
        ctx.fillRect(Math.round(v.x(m.t)), v.h - 3 - h, uw, h);
      }
    },
    describe:
      o.describe ??
      ((t) => {
        const here = sorted.filter((m) => Math.floor(t) === m.t && m.label);
        return here.length ? here.map((m) => m.label).join(", ") : null;
      }),
  };
}

/** An amount a unit: damage dealt, damage taken. Several units to a pixel show the most of them. */
export function barLane(o: {
  id: string;
  label: string;
  values: ArrayLike<number>;
  height?: number;
  color?: string;
  max?: number;
  describe?: (t: number) => string | null;
}): Lane {
  let max = o.max ?? 0;
  if (!o.max) for (let i = 0; i < o.values.length; i++) if (o.values[i] > max) max = o.values[i];
  max = max || 1;
  return {
    id: o.id,
    label: o.label,
    height: o.height ?? 28,
    draw(ctx, v) {
      ctx.fillStyle = o.color ?? COLORS.lime;
      const px = new Map<number, number>();
      eachUnit(
        v,
        (u, x) => {
          const val = o.values[u];
          if (!val) return;
          const k = Math.floor(x);
          px.set(k, Math.max(px.get(k) ?? 0, val));
        },
        o.values.length,
      );
      const uw = Math.max(1, Math.min(8, 1 / v.upp - 1));
      for (const [x, val] of px) {
        const h = Math.max(2, ((v.h - 4) * val) / max);
        ctx.fillRect(x, v.h - 2 - h, uw, h);
      }
    },
    describe: o.describe ?? ((t) => (o.values[Math.floor(t)] ? String(o.values[Math.floor(t)]) : null)),
  };
}

/** A value over time, 0..max: hitpoints, prayer. NaN leaves a gap. */
export function curveLane(o: {
  id: string;
  label: string;
  values: ArrayLike<number>;
  max: number | ArrayLike<number>;
  height?: number;
  color?: string;
  fill?: boolean;
  describe?: (t: number) => string | null;
}): Lane {
  const maxAt = (u: number) => (typeof o.max === "number" ? o.max : o.max[u] || 1);
  return {
    id: o.id,
    label: o.label,
    height: o.height ?? 32,
    draw(ctx, v) {
      const color = o.color ?? COLORS.lime;
      const y = (u: number) => 2 + (v.h - 4) * (1 - Math.max(0, Math.min(1, o.values[u] / maxAt(u))));
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let pen = false;
      const pts: [number, number][] = [];
      eachUnit(
        v,
        (u, x) => {
          const val = o.values[u];
          if (Number.isNaN(val)) {
            pen = false;
            return;
          }
          const yy = y(u);
          if (!pen) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
          pts.push([x, yy]);
          pen = true;
        },
        o.values.length,
      );
      ctx.stroke();
      if (o.fill && pts.length) {
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], v.h);
        for (const [x, yy] of pts) ctx.lineTo(x, yy);
        ctx.lineTo(pts[pts.length - 1][0], v.h);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    },
    describe:
      o.describe ??
      ((t) => {
        const val = o.values[Math.floor(t)];
        return Number.isNaN(val) || val == null ? null : `${val} / ${maxAt(Math.floor(t))}`;
      }),
  };
}

/** A state a unit, as colour: attacking, cooling down, lost, nothing to hit. 0 draws nothing. */
export function stateLane(o: {
  id: string;
  label: string;
  states: ArrayLike<number>;
  colors: Record<number, string>;
  /** where several units share a pixel, the state drawn is the one listed first */
  priority?: number[];
  height?: number;
  describe?: (t: number) => string | null;
}): Lane {
  const rank = new Map((o.priority ?? Object.keys(o.colors).map(Number)).map((s, i) => [s, i]));
  return {
    id: o.id,
    label: o.label,
    height: o.height ?? 18,
    draw(ctx, v) {
      const px = new Map<number, [number, number]>();
      eachUnit(
        v,
        (u, x, uw) => {
          const s = o.states[u];
          if (!s) return;
          const k = Math.floor(x);
          const was = px.get(k);
          if (was == null || (rank.get(s) ?? 99) < (rank.get(was[0]) ?? 99)) px.set(k, [s, Math.max(1, uw - (uw > 4 ? 1 : 0))]);
        },
        o.states.length,
      );
      for (const [x, [s, w]] of px) {
        ctx.fillStyle = o.colors[s] ?? COLORS.faint;
        ctx.fillRect(x, 3, w, v.h - 6);
      }
    },
    describe: o.describe,
  };
}

export interface Row {
  label: string;
  /** the unit values[0] belongs to */
  from: number;
  /** 0..1 a unit, NaN where it isn't known (drawn as a thin line while `present`) */
  values: ArrayLike<number>;
  present?: ArrayLike<number>;
  color?: string;
  /** a unit where it ends with a mark (a death) */
  endAt?: number | null;
}

/** Several thin rows in one lane: each foe's life, its health as the bar's height. */
export function rowsLane(o: { id: string; label: string; rows: Row[]; rowHeight?: number; describe?: (t: number) => string | null }): Lane {
  const rh = o.rowHeight ?? 14;
  return {
    id: o.id,
    label: o.label,
    height: Math.max(1, o.rows.length) * rh + 4,
    draw(ctx, v) {
      ctx.font = "13px ui-monospace, monospace";
      ctx.textBaseline = "middle";
      o.rows.forEach((r, i) => {
        const top = 2 + i * rh;
        const color = r.color ?? COLORS.pink;
        const a = Math.max(Math.floor(v.from), r.from),
          b = Math.min(Math.ceil(v.to), r.from + r.values.length - 1);
        let labelX = -1;
        for (let u = a; u <= b; u++) {
          const k = u - r.from;
          const val = r.values[k];
          const x = v.x(u),
            w = Math.max(1, v.x(u + 1) - x);
          if (r.present && !r.present[k]) continue;
          if (labelX < 0) labelX = x;
          if (Number.isNaN(val)) {
            ctx.fillStyle = COLORS.faint;
            ctx.fillRect(x, top + rh - 4, w, 1);
          } else {
            const h = Math.max(1, (rh - 4) * val);
            ctx.fillStyle = color;
            ctx.globalAlpha = 0.85;
            ctx.fillRect(x, top + rh - 3 - h, w, h);
            ctx.globalAlpha = 1;
          }
        }
        if (r.endAt != null && r.endAt >= v.from && r.endAt <= v.to) {
          ctx.fillStyle = COLORS.ink;
          ctx.fillRect(v.x(r.endAt), top, 2, rh - 2);
        }
        if (labelX >= 0) {
          ctx.fillStyle = COLORS.dim;
          ctx.fillText(r.label, Math.max(2, labelX) + 3, top + rh / 2 - 1);
        }
      });
    },
    describe: o.describe,
  };
}
