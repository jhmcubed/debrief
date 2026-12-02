import type { Study } from "./study";

/**
 * Two fights of one boss, lined up: the ticks where both reached the same point (the game's timer starting, each phase
 * the boss calls, each of a raid's rooms, the kill) are anchors, and between two anchors one fight's time is stretched
 * in a straight line to the other's. Outside the first and last anchor a tick is a tick.
 *
 * The split table comes from the same anchors: each stretch between two of them, how long each fight took over it.
 */
export interface Point {
  key: string;
  /** what's said of the stretch it begins */
  name: string;
  t: number;
}

export interface Anchor {
  key: string;
  name: string;
  a: number;
  b: number;
}

export interface Stretch {
  name: string;
  /** where it starts and ends, in each fight's ticks */
  a: [number, number];
  b: [number, number];
}

export interface Alignment {
  anchors: Anchor[];
  stretches: Stretch[];
  /** what the anchors were: "phases", "splits", "the kill" or "nothing" */
  by: string;
  toB(tA: number): number;
  toA(tB: number): number;
}

/** A fight's points to line up on, in tick order. */
export function points(s: Study): Point[] {
  const out: Point[] = [];
  const end = s.kill?.t ?? s.main?.diedAt ?? null;
  if (s.start != null) out.push({ key: "start", name: s.phases.length && !s.phases[0].said ? s.phases[0].name : "start", t: s.start });
  else if (s.attacks.length) out.push({ key: "first-attack", name: "from the first attack", t: s.attacks[0].t });
  const seen = new Map<string, number>();
  const nth = (k: string) => {
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return n;
  };
  for (const p of s.phases) if (p.said) out.push({ key: `phase:${p.name}#${nth("phase:" + p.name)}`, name: p.name, t: p.from });
  for (const x of s.times.splits) out.push({ key: `split:${x.name}#${nth("split:" + x.name)}`, name: x.name, t: x.from });
  if (end != null) out.push({ key: "end", name: "the kill", t: end });
  return out.sort((x, y) => x.t - y.t);
}

/** Lines b up on a. */
export function align(a: Study, b: Study): Alignment {
  const pb = new Map(points(b).map((p) => [p.key, p]));
  const shared = points(a)
    .filter((p) => pb.has(p.key))
    .map((p) => ({ key: p.key, name: p.name, a: p.t, b: pb.get(p.key)!.t }));
  const anchors = increasing(shared);
  const stretches: Stretch[] = [];
  for (let i = 0; i + 1 < anchors.length; i++) {
    const x = anchors[i],
      y = anchors[i + 1];
    stretches.push({ name: x.key === "end" ? "after" : x.name, a: [x.a, y.a], b: [x.b, y.b] });
  }
  const keys = anchors.map((x) => x.key);
  const by = keys.some((k) => k.startsWith("phase:"))
    ? "phases"
    : keys.some((k) => k.startsWith("split:"))
      ? "splits"
      : keys.includes("end")
        ? "the kill"
        : "nothing";
  return {
    anchors,
    stretches,
    by,
    toB: (t) => through(anchors, "a", "b", t),
    toA: (t) => through(anchors, "b", "a", t),
  };
}

/** The longest run of anchors that goes forward in both fights (one out of order would fold time back on itself). */
function increasing(xs: Anchor[]): Anchor[] {
  if (!xs.length) return [];
  const best = xs.map(() => 1),
    prev = xs.map(() => -1);
  for (let i = 0; i < xs.length; i++)
    for (let j = 0; j < i; j++)
      if (xs[j].a < xs[i].a && xs[j].b < xs[i].b && best[j] + 1 > best[i]) {
        best[i] = best[j] + 1;
        prev[i] = j;
      }
  let i = best.indexOf(Math.max(...best));
  const out: Anchor[] = [];
  for (; i >= 0; i = prev[i]) out.unshift(xs[i]);
  return out;
}

/** t on one side's clock, on the other's: a straight line between the anchors either side, a tick a tick beyond. */
function through(anchors: Anchor[], from: "a" | "b", to: "a" | "b", t: number): number {
  if (!anchors.length) return t;
  const first = anchors[0],
    last = anchors[anchors.length - 1];
  if (t <= first[from]) return first[to] + (t - first[from]);
  if (t >= last[from]) return last[to] + (t - last[from]);
  let lo = 0,
    hi = anchors.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (anchors[mid][from] <= t) lo = mid;
    else hi = mid;
  }
  const x = anchors[lo],
    y = anchors[hi];
  return x[to] + ((t - x[from]) * (y[to] - x[to])) / (y[from] - x[from]);
}
