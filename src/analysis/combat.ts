import { ME, foeIndexAt, type Fight, type Foe } from "../recording/fight";
import type { Attack } from "./attacks";
import type { Split } from "./times";

/** What each tick was, for the lost-ticks lane. */
export const TICK_ATTACK = 1;
export const TICK_COOLDOWN = 2;
export const TICK_LOST = 3;
/** ready, but with no target alive in sight: not counted as lost */
export const TICK_NO_TARGET = 4;

export interface LostTicks {
  /** per tick: 0 before the first attack and after the last foe, else one of the TICK_ constants */
  state: Uint8Array;
  lost: number;
  noTarget: number;
}

/**
 * Lost ticks: after an attack, once its cooldown has passed, each tick on which no new attack began, counted only
 * while the player was alive and their target was an NPC in sight with health left, and only up to a split's edge or
 * a death. Ticks with no such target are told apart (TICK_NO_TARGET), not counted: running between phases, a boss
 * underground, a wave not spawned yet. The idea is Blert's; the rules are written here plainly so nobody reads more
 * into the number than it says.
 */
export function lostTicks(f: Fight, attacks: Attack[], splits: Split[]): LostTicks {
  const state = new Uint8Array(f.ticks);
  const foesByIndex = new Map(f.foes.map((x) => [x.index, x]));
  const myDeath = f.deaths.find((d) => d.who === ME)?.t ?? Infinity;
  const edges = [...new Set(splits.flatMap((s) => [s.from, s.to]))].sort((a, b) => a - b);
  let lost = 0;
  let noTarget = 0;
  for (let i = 0; i < attacks.length; i++) {
    const a = attacks[i];
    state[a.t] = TICK_ATTACK;
    const next = i + 1 < attacks.length ? attacks[i + 1].t : f.ticks;
    const ready = a.t + Math.max(1, a.cooldown);
    for (let t = a.t + 1; t < Math.min(ready, next); t++) state[t] = TICK_COOLDOWN;
    if (a.cooldown <= 0) continue;
    // (the first split edge after this attack: a gap is never counted across one)
    const edge = edges.find((e) => e > a.t) ?? Infinity;
    for (let t = ready; t < next; t++) {
      if (t >= myDeath || t >= edge || f.me.hp[t] <= 0) break;
      if (targetAlive(f, foesByIndex, t)) {
        state[t] = TICK_LOST;
        lost++;
      } else {
        state[t] = TICK_NO_TARGET;
        noTarget++;
      }
    }
  }
  return { state, lost, noTarget };
}

function targetAlive(f: Fight, foes: Map<number, Foe>, t: number): boolean {
  const idx = f.me.target[t];
  if (idx < 0) return false;
  const foe = foes.get(idx);
  if (!foe) return false;
  if (foe.diedAt != null && t >= foe.diedAt) return false;
  const i = foeIndexAt(foe, t);
  if (i < 0 || !foe.seen[i]) return false;
  const hp = foe.hp[i];
  return !(hp === 0);
}

export interface Damage {
  /** the player's own hitsplats on NPCs, per tick */
  dealt: Float32Array;
  /** hitsplats on the player, per tick */
  taken: Float32Array;
  dealtTotal: number;
  takenTotal: number;
  /** the player's hitsplats, and how many of them were 0 */
  hits: number;
  zeros: number;
  maxHit: number;
  /** everyone's recorded damage on each foe (the game shows at most a few hitsplats at once: a lower bound) */
  onFoe: Map<number, number>;
  /** the player's own on each foe */
  mineOnFoe: Map<number, number>;
}

export function damage(f: Fight): Damage {
  const dealt = new Float32Array(f.ticks);
  const taken = new Float32Array(f.ticks);
  const onFoe = new Map<number, number>();
  const mineOnFoe = new Map<number, number>();
  let dealtTotal = 0,
    takenTotal = 0,
    hits = 0,
    zeros = 0,
    maxHit = 0;
  for (const h of f.hits) {
    if (!h.hp || h.t >= f.ticks) continue;
    if (h.on === ME) {
      taken[h.t] += h.amount;
      takenTotal += h.amount;
    } else if (h.on >= 0) {
      onFoe.set(h.on, (onFoe.get(h.on) || 0) + h.amount);
      if (h.mine) {
        dealt[h.t] += h.amount;
        dealtTotal += h.amount;
        hits++;
        if (h.amount === 0) zeros++;
        if (h.amount > maxHit) maxHit = h.amount;
        mineOnFoe.set(h.on, (mineOnFoe.get(h.on) || 0) + h.amount);
      }
    }
  }
  return { dealt, taken, dealtTotal, takenTotal, hits, zeros, maxHit, onFoe, mineOnFoe };
}

/**
 * The fight's main foe: the one named as the recording is (its label), else the one the player dealt the most to,
 * else the one that took the most from anyone.
 */
export function mainFoe(f: Fight, d: Damage): Foe | null {
  if (!f.foes.length) return null;
  const label = f.header.label.toLowerCase().replace(/^the /, "");
  const named = f.foes.filter((x) => label && x.name.toLowerCase().replace(/^the /, "") === label);
  const score = (x: Foe) => (d.mineOnFoe.get(x.index) || 0) * 1e6 + (d.onFoe.get(x.index) || 0);
  const pool = named.length ? named : f.foes;
  return [...pool].sort((a, b) => score(b) - score(a))[0];
}

/** The foes worth a row on the timeline: those that took damage or attacked the player, the most hit first. */
export function foesOfNote(f: Fight, d: Damage, most = 8): Foe[] {
  const score = (x: Foe) => (d.onFoe.get(x.index) || 0) + (d.mineOnFoe.get(x.index) || 0) * 10;
  return [...f.foes]
    .filter((x) => score(x) > 0 || f.me.target.includes(x.index))
    .sort((a, b) => score(b) - score(a))
    .slice(0, most)
    .sort((a, b) => a.from - b.from);
}
