import type { FightMeta, PageData } from "../relay";
import type { FightRef } from "../url";
import type { Study } from "./study";
import { seconds } from "./times";

/**
 * One boss across many kills: everyone's times from the pages' histories (which outlive the recordings), one page's
 * trend, and, from the recordings still on the relay, where the player stood and what the boss did, phase by phase.
 */

/** A boss's name as the pages' histories key it: "The Fractured Archive" and "Fractured Archive" are one boss. */
export const bossKey = (s: string | null | undefined) =>
  (s ?? "")
    .trim()
    .toLowerCase()
    .replace(/^the\s+/, "");

export interface BoardRow {
  channel: string;
  name: string;
  /** the boss as the kill line named it */
  boss: string;
  time: string;
  sec: number;
  /** when, ms */
  at: number;
  /** the personal best the kill line gave, at the time */
  pb: string | null;
  /** the fight, when its recording was kept with the time */
  id: string | null;
  /** its recording is on the relay for everyone */
  open: boolean;
  /** the page's fastest */
  best: boolean;
}

/** Whether a fight on a page is a kill of the boss: by its times, its label or its foe. */
export function isBoss(f: FightMeta, key: string): boolean {
  return bossKey(f.label) === key || bossKey(f.foe) === key || !!f.times?.some((t) => bossKey(t.boss) === key);
}

/** Every recorded kill time of the boss, every page's, fastest first. */
export function board(pages: PageData[], key: string): BoardRow[] {
  const rows: BoardRow[] = [];
  for (const p of pages) {
    const open = new Set(p.fights.map((f) => f.id));
    const mine: BoardRow[] = [];
    for (const e of p.history) {
      if (bossKey(e.boss) !== key || !e.time) continue;
      mine.push({ channel: p.channel, name: p.name, boss: e.boss, time: e.time, sec: seconds(e.time), at: e.at, pb: e.pb ?? null, id: e.id ?? null, open: !!e.id && open.has(e.id), best: false });
    }
    // (a kill whose fight carries its time but the history doesn't: older pages)
    for (const f of p.fights)
      for (const t of f.times ?? [])
        if (bossKey(t.boss) === key && t.time && !mine.some((r) => r.id === f.id))
          mine.push({ channel: p.channel, name: p.name, boss: t.boss ?? f.label, time: t.time, sec: seconds(t.time), at: f.at, pb: t.pb ?? null, id: f.id, open: true, best: false });
    const fastest = mine.reduce<BoardRow | null>((b, r) => (Number.isFinite(r.sec) && (!b || r.sec < b.sec) ? r : b), null);
    if (fastest) fastest.best = true;
    rows.push(...mine);
  }
  return rows.filter((r) => Number.isFinite(r.sec)).sort((a, b) => a.sec - b.sec || a.at - b.at);
}

export interface BossSummary {
  key: string;
  /** the name most of its kill lines and fights give it */
  name: string;
  kills: number;
  pages: number;
  /** public recordings of it */
  fights: number;
}

/** Every boss on the relay with a kill time or a public fight, the most killed first. */
export function bosses(pages: PageData[]): BossSummary[] {
  const by = new Map<string, { names: Map<string, number>; kills: number; pages: Set<string>; fights: number }>();
  const at = (name: string) => {
    const key = bossKey(name);
    if (!key) return null;
    if (!by.has(key)) by.set(key, { names: new Map(), kills: 0, pages: new Set(), fights: 0 });
    const b = by.get(key)!;
    b.names.set(name, (b.names.get(name) ?? 0) + 1);
    return b;
  };
  for (const p of pages) {
    for (const e of p.history) {
      const b = at(e.boss);
      if (b) (b.kills++, b.pages.add(p.channel));
    }
    for (const f of p.fights) {
      const b = at(f.label || f.foe);
      if (b) (b.fights++, b.pages.add(p.channel));
    }
  }
  return [...by]
    .map(([key, b]) => ({ key, name: [...b.names].sort((x, y) => y[1] - x[1])[0][0], kills: b.kills, pages: b.pages.size, fights: b.fights }))
    .sort((a, b) => b.kills + b.fights - (a.kills + a.fights) || a.name.localeCompare(b.name));
}

export interface TrendPoint {
  at: number;
  sec: number;
  time: string;
  id: string | null;
  open: boolean;
  /** the quickest recorded so far */
  best: number;
  /** the personal best the game said, at the time (it counts kills that weren't recorded) */
  pb: number | null;
  /** this kill set a new quickest */
  record: boolean;
}

/** One page's times at the boss, oldest first, with the quickest so far and the game's own PB. */
export function trend(rows: BoardRow[], channel: string): TrendPoint[] {
  let best = Infinity;
  return rows
    .filter((r) => r.channel === channel)
    .sort((a, b) => a.at - b.at)
    .map((r) => {
      const record = r.sec < best;
      best = Math.min(best, r.sec);
      const pb = r.pb ? seconds(r.pb) : NaN;
      return { at: r.at, sec: r.sec, time: r.time, id: r.id, open: r.open, best, pb: Number.isFinite(pb) ? Math.min(pb, r.sec) : null, record };
    });
}

// ---- across the recordings

/** How far from the boss a tile can be and still count (a walk in from the bank isn't the fight). */
export const REACH = 30;

export interface Around {
  /** the player's tile each tick, relative to where the boss was first seen; NaN where not known or too far */
  x: Float32Array;
  y: Float32Array;
  /** the boss's first seen tile (or the player's first, with no boss), the origin */
  ox: number;
  oy: number;
}

/** A fight's path, relative to where its boss was first seen, so kills in different instances share one map. */
export function around(s: Study): Around {
  const f = s.fight;
  let ox = NaN,
    oy = NaN;
  const boss = s.main;
  if (boss) {
    const i = boss.seen.findIndex((v, k) => v === 1 && boss.x[k] !== 0);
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
  return { x, y, ox, oy };
}

export interface Segment {
  name: string;
  from: number;
  /** its last tick */
  to: number;
}

/** A kill in stretches: the boss's phases, else the rooms or waves, else the whole fight from the game's timer. */
export function segments(s: Study): Segment[] {
  if (s.phases.length) return s.phases.map((p) => ({ name: p.name, from: p.from, to: p.to }));
  if (s.times.splits.length) return s.times.splits.map((x) => ({ name: x.name, from: x.from, to: x.to }));
  const from = Math.max(0, s.start ?? s.attacks[0]?.t ?? 0);
  return [{ name: "the fight", from, to: Math.max(from, s.length) }];
}

export interface Heat {
  /** the tiles covered, relative to the boss's first tile: lo..hi on both axes */
  lo: number;
  hi: number;
  /** ticks stood on each tile, row by row from the north (y = hi) */
  ticks: Float32Array;
  max: number;
  /** how many kills it's from */
  kills: number;
}

export interface SegmentAcross {
  name: string;
  /** each kill's: how long, and the boss's animations by ticks since the stretch began */
  kills: { i: number; ticks: number; anims: { dt: number; anim: number }[] }[];
}

export interface Across {
  kills: { ref: FightRef; name: string; time: string | null; sec: number; ticks: number }[];
  heat: Heat;
  segments: SegmentAcross[];
}

/** Many kills of one boss read together: where the player stood over all of them, and each stretch's timings. */
export function across(read: { ref: FightRef; s: Study }[]): Across {
  const count = new Map<string, number>();
  let lo = -4,
    hi = 4;
  const segs = new Map<string, SegmentAcross>();
  const kills = read.map(({ ref, s }, i) => {
    // where they stood, from the game's timer to the kill
    const a = around(s);
    const from = Math.max(0, s.start ?? 0),
      to = Math.min(s.fight.ticks - 1, s.length);
    for (let t = from; t <= to; t++) {
      if (Number.isNaN(a.x[t])) continue;
      const k = `${a.x[t]},${a.y[t]}`;
      count.set(k, (count.get(k) ?? 0) + 1);
      lo = Math.min(lo, a.x[t], a.y[t]);
      hi = Math.max(hi, a.x[t], a.y[t]);
    }
    // what the boss did in each stretch, counted from its start
    const boss = s.main;
    for (const g of segments(s)) {
      if (!segs.has(g.name)) segs.set(g.name, { name: g.name, kills: [] });
      const anims = boss
        ? s.fight.anims.filter((x) => x.who === boss.index && x.anim >= 0 && x.t >= g.from && x.t <= g.to).map((x) => ({ dt: x.t - g.from, anim: x.anim }))
        : [];
      segs.get(g.name)!.kills.push({ i, ticks: g.to - g.from + 1, anims });
    }
    return { ref, name: s.name, time: s.kill?.time ?? null, sec: s.kill?.sec ?? s.length * 0.6, ticks: s.length };
  });
  const side = hi - lo + 1;
  const ticks = new Float32Array(side * side);
  let max = 0;
  for (const [k, n] of count) {
    const [x, y] = k.split(",").map(Number);
    const i = (hi - y) * side + (x - lo);
    ticks[i] = n;
    max = Math.max(max, n);
  }
  return { kills, heat: { lo, hi, ticks, max, kills: read.length }, segments: [...segs.values()] };
}

/** How often each of the boss's animations began in a stretch, over every kill. */
export function animCounts(seg: SegmentAcross): Map<number, number> {
  const n = new Map<number, number>();
  for (const k of seg.kills) for (const an of k.anims) n.set(an.anim, (n.get(an.anim) ?? 0) + 1);
  return n;
}

/**
 * A stretch's leading animations: its commonest, up to `most`, each begun at least twice (once is noise). Ties go to
 * the one commonest over every stretch, then the lower number, so the same kills always give the same leaders.
 */
export function leaders(seg: SegmentAcross, overall: Map<number, number>, most = 3): { anim: number; n: number }[] {
  return [...animCounts(seg)]
    .filter(([, n]) => n >= 2)
    .sort((p, q) => q[1] - p[1] || (overall.get(q[0]) ?? 0) - (overall.get(p[0]) ?? 0) || p[0] - q[0])
    .slice(0, most)
    .map(([anim, n]) => ({ anim, n }));
}

/**
 * A colour for each stretch's leading animations, so every stretch shows its own (the commonest over the whole fight
 * would leave a stretch's own moves grey). An animation gets one colour, the same in every stretch it leads, and it
 * differs from the colours of the animations it leads a stretch beside. The commonest overall choose first; one with
 * no colour left goes without. Two animations may share a colour only if they never lead the same stretch, so within
 * a stretch's view (where only its leaders are coloured) a colour is always one animation.
 */
export function animColors(segs: SegmentAcross[], slots: number): { overall: Map<number, number>; slot: Map<number, number> } {
  const overall = new Map<number, number>();
  for (const g of segs) for (const [anim, n] of animCounts(g)) overall.set(anim, (overall.get(anim) ?? 0) + n);
  const beside = new Map<number, Set<number>>();
  for (const g of segs) {
    const lead = leaders(g, overall, slots).map((l) => l.anim);
    for (const a of lead) for (const b of lead) if (a !== b) (beside.get(a) ?? beside.set(a, new Set()).get(a)!).add(b);
    for (const a of lead) if (!beside.has(a)) beside.set(a, new Set());
  }
  const slot = new Map<number, number>();
  for (const anim of [...beside.keys()].sort((p, q) => (overall.get(q) ?? 0) - (overall.get(p) ?? 0) || p - q)) {
    const taken = new Set([...beside.get(anim)!].map((b) => slot.get(b)));
    for (let s = 0; s < slots; s++)
      if (!taken.has(s)) {
        slot.set(anim, s);
        break;
      }
  }
  return { overall, slot };
}
