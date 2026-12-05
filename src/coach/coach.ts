import { ME, prayersAt, weaponAt, type Fight } from "../recording/fight";
import { align } from "../analysis/align";
import { TICK_LOST } from "../analysis/combat";
import { clock } from "../analysis/times";
import type { Study } from "../analysis/study";

/**
 * The coach: what a study of one fight says a player could do better, as facts a person or a language model can act
 * on. Everything here is counted from the recording's ticks, never guessed:
 *
 * - the longest stretches of lost ticks (a weapon ready, a target alive in sight, no attack begun), and in which phase;
 * - weapon swaps, and the lost ticks that came right after one (a swap that cost an attack);
 * - every hit taken, how much of it landed with no protection prayer up, and the biggest ones;
 * - the ticks the boss was alive and in sight with no protection prayer up at all;
 * - each phase's length, and against another kill of the same boss, where the time went stretch by stretch;
 * - the moment worth practising: just before the death, else the longest stretch of lost ticks, else the biggest hit.
 *
 * `coach()` keeps names (attacks, phases, prayers, weapons) for the MCP server and the page. `recapFacts()` turns it
 * into numbers only, for the relay's recap: names are strings anyone could send it, so the model behind the recap is
 * never given one a browser wrote (see the relay's recap.ts).
 */

export const COACH_V = 1;

export interface Stretch {
  from: number;
  to: number;
  ticks: number;
  /** the phase it began in, when the boss's phases are known */
  phase: string | null;
}

export interface BigHit {
  t: number;
  amount: number;
  /** a protection prayer was up as it landed */
  protected: boolean;
  /** the overhead up then, if any */
  prayer: string | null;
}

export interface Moment {
  t: number;
  /** why this one */
  why: string;
}

export interface Coaching {
  v: typeof COACH_V;
  name: string;
  /** the fight's length to its kill (or the boss's death, or the recording's end), in ticks */
  length: number;
  kill: { time: string; seconds: number; pb: string | null; best: boolean } | null;
  died: boolean;
  attacks: number;
  specials: number;
  /** every attack, by name, most first */
  attackCounts: { name: string; n: number }[];
  lostTicks: number;
  noTargetTicks: number;
  lostStretches: Stretch[];
  weaponSwaps: number;
  lostAfterSwaps: number;
  hitsTaken: number;
  damageTaken: number;
  damageTakenUnprotected: number;
  biggestHits: BigHit[];
  protectionOffTicks: number;
  phases: { name: string; ticks: number }[];
  practise: Moment | null;
}

/** How long after a swap a lost tick counts against it. */
export const SWAP_WINDOW = 3;
const STRETCHES = 3;
const BIG_HITS = 3;
const PROTECT = /^PROTECT_FROM_/;

/** Runs of lost ticks, longest first (ties: earliest first). */
export function lostStretches(s: Study, most = STRETCHES): Stretch[] {
  const runs: Stretch[] = [];
  const st = s.lost.state;
  for (let t = 0; t < st.length; t++) {
    if (st[t] !== TICK_LOST) continue;
    let e = t;
    while (e + 1 < st.length && st[e + 1] === TICK_LOST) e++;
    runs.push({ from: t, to: e, ticks: e - t + 1, phase: s.phases.find((p) => t >= p.from && t <= p.to)?.name ?? null });
    t = e;
  }
  return runs.sort((a, b) => b.ticks - a.ticks || a.from - b.from).slice(0, most);
}

const overhead = (f: Fight, t: number): string | null => {
  // (a hit lands a tick or more after its attack: a prayer up on either tick counts, as the game reads it on the hit)
  for (const at of [t, t - 1]) {
    const p = prayersAt(f, Math.max(0, at)).find((x) => PROTECT.test(x));
    if (p) return p;
  }
  return null;
};
const prayerWords = (p: string | null) => (p ? p.toLowerCase().replace(/_/g, " ") : null);

export function coach(s: Study): Coaching {
  const f = s.fight;
  const end = Math.min(f.ticks - 1, s.length);
  // weapon swaps, and the lost ticks just after each
  const swaps: number[] = [];
  let w = -2;
  for (const line of f.worn) {
    const id = line.items[3] ?? -1;
    if (w !== -2 && id !== w && line.t <= end) swaps.push(line.t);
    w = id;
  }
  let lostAfterSwaps = 0;
  const counted = new Set<number>();
  for (const t0 of swaps) {
    for (let t = t0; t <= t0 + SWAP_WINDOW && t < s.lost.state.length; t++) {
      if (s.lost.state[t] === TICK_LOST && !counted.has(t)) (counted.add(t), lostAfterSwaps++);
    }
  }
  // hits taken, and what was up as they landed
  const taken = f.hits.filter((h) => h.on === ME && h.hp && !h.heal && h.t <= end);
  let unprotected = 0;
  const hits: BigHit[] = taken.map((h) => {
    const p = overhead(f, h.t);
    if (!p) unprotected += h.amount;
    return { t: h.t, amount: h.amount, protected: !!p, prayer: prayerWords(p) };
  });
  const biggest = hits.filter((h) => h.amount > 0).sort((a, b) => b.amount - a.amount || a.t - b.t).slice(0, BIG_HITS);
  // the boss alive and in sight with no protection prayer up
  let off = 0;
  if (s.main) {
    const m = s.main;
    for (let t = Math.max(0, m.from, s.start ?? 0); t <= Math.min(end, m.to); t++) {
      if (m.diedAt != null && t >= m.diedAt) break;
      const i = t - m.from;
      if (!m.seen[i] || f.me.hp[t] <= 0) continue;
      if (!prayersAt(f, t).some((x) => PROTECT.test(x))) off++;
    }
  }
  const died = f.deaths.some((d) => d.who === ME);
  const stretches = lostStretches(s);
  const myDeath = f.deaths.find((d) => d.who === ME)?.t;
  const practise: Moment | null =
    myDeath != null
      ? { t: Math.max(0, myDeath - 15), why: "nine seconds before you died" }
      : stretches[0]
        ? { t: Math.max(0, stretches[0].from - 3), why: `the longest stretch of lost ticks (${stretches[0].ticks})` }
        : biggest[0]
          ? { t: Math.max(0, biggest[0].t - 5), why: `the biggest hit you took (${biggest[0].amount})` }
          : null;
  return {
    v: COACH_V,
    name: s.name,
    length: s.length,
    kill: s.kill ? { time: s.kill.time, seconds: s.kill.sec, pb: s.kill.pb, best: s.kill.best } : null,
    died,
    attacks: s.attacks.length,
    specials: s.attacks.filter((a) => a.spec).length,
    attackCounts: s.counts.map((c) => ({ name: c.name, n: c.n })),
    lostTicks: s.lost.lost,
    noTargetTicks: s.lost.noTarget,
    lostStretches: stretches,
    weaponSwaps: swaps.length,
    lostAfterSwaps,
    hitsTaken: taken.length,
    damageTaken: taken.reduce((a, h) => a + h.amount, 0),
    damageTakenUnprotected: unprotected,
    biggestHits: biggest,
    protectionOffTicks: off,
    phases: s.phases.map((p) => ({ name: p.name, ticks: p.to - p.from + 1 })),
    practise,
  };
}

/** The numbers the relay's recap is written from (its recap.ts checks each). No names: see the top of this file. */
export interface RecapFacts {
  v: number;
  length: number;
  kill_seconds: number | null;
  died: boolean;
  attacks: number;
  specials: number;
  lost_ticks: number;
  no_target_ticks: number;
  lost_stretches: { from: number; ticks: number; phase: number | null }[];
  weapon_swaps: number;
  lost_after_swaps: number;
  hits_taken: number;
  damage_taken: number;
  damage_taken_unprotected: number;
  biggest_hits: { t: number; amount: number; protected: boolean }[];
  protection_off_ticks: number;
  phase_ticks: number[];
}

export function recapFacts(c: Coaching): RecapFacts {
  const phaseNo = (name: string | null) => (name == null ? null : c.phases.findIndex((p) => p.name === name) + 1 || null);
  return {
    v: c.v,
    length: c.length,
    kill_seconds: c.kill ? Math.round(c.kill.seconds * 100) / 100 : null,
    died: c.died,
    attacks: c.attacks,
    specials: c.specials,
    lost_ticks: c.lostTicks,
    no_target_ticks: c.noTargetTicks,
    lost_stretches: c.lostStretches.map((x) => ({ from: x.from, ticks: x.ticks, phase: phaseNo(x.phase) })),
    weapon_swaps: c.weaponSwaps,
    lost_after_swaps: c.lostAfterSwaps,
    hits_taken: c.hitsTaken,
    damage_taken: c.damageTaken,
    damage_taken_unprotected: c.damageTakenUnprotected,
    biggest_hits: c.biggestHits.map((h) => ({ t: h.t, amount: h.amount, protected: h.protected })),
    protection_off_ticks: c.protectionOffTicks,
    phase_ticks: c.phases.slice(0, 12).map((p) => p.ticks),
  };
}

/** Two kills of one boss, stretch by stretch: where `a` gained or lost time on `b`. */
export interface StretchDiff {
  name: string;
  a: number;
  b: number;
  /** a's ticks less b's: above 0, a was slower */
  diff: number;
}

export function compareKills(a: Study, b: Study): { by: string; stretches: StretchDiff[]; total: { a: number; b: number; diff: number } } {
  const al = align(a, b);
  const stretches = al.stretches.map((x) => {
    const ta = x.a[1] - x.a[0],
      tb = x.b[1] - x.b[0];
    return { name: x.name, a: ta, b: tb, diff: ta - tb };
  });
  return { by: al.by, stretches, total: { a: a.length, b: b.length, diff: a.length - b.length } };
}

/** A tick as the game shows a time, from the fight's start: 98 → "0:58.80". */
export const at = (t: number) => clock(t);

/** The weapon's name at a tick, for the coach's words. */
export const weaponName = (f: Fight, t: number) => {
  const id = weaponAt(f, t);
  return id >= 0 ? (f.itemNames[id] ?? `item ${id}`) : null;
};
