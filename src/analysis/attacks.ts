import table from "../data/blert-attacks.json";
import { ME, weaponAt, type Fight } from "../recording/fight";

/** One of Blert's attack definitions (blert-io/protos, attack_definitions.json, MIT). */
interface AttackDef {
  name: string;
  weaponIds: number[];
  animationIds: number[];
  cooldown: number;
  category: "MELEE" | "RANGED" | "MAGIC";
  specCost?: number;
  continuousAnimation?: boolean;
  animationFrameMax?: number;
}

const DEFS = table as AttackDef[];
const BY_ANIM = new Map<number, AttackDef[]>();
const BY_WEAPON = new Map<number, AttackDef[]>();
for (const d of DEFS) {
  for (const a of d.animationIds) if (a >= 0) (BY_ANIM.get(a) ?? BY_ANIM.set(a, []).get(a)!).push(d);
  for (const w of d.weaponIds) if (w >= 0) (BY_WEAPON.get(w) ?? BY_WEAPON.set(w, []).get(w)!).push(d);
}

/** The animations Blert calls continuous (the blowpipes'): their frames starting over is always a new attack. */
const CONTINUOUS = new Set(DEFS.filter((d) => d.continuousAnimation).flatMap((d) => d.animationIds));

/** Every animation Blert's table knows as an attack. */
export const isAttackAnimation = (anim: number): boolean => BY_ANIM.has(anim);

export type Style = "melee" | "ranged" | "magic" | "unknown";

export interface Attack {
  t: number;
  anim: number;
  /** the weapon worn as it began (-1 none known) */
  weapon: number;
  /** what it's called: the weapon's own name where the recording has it */
  name: string;
  /** Blert's name for it (TWISTED_BOW, CLAW_SPEC) */
  kind: string;
  style: Style;
  /** ticks until the next attack can begin, at the fastest style */
  cooldown: number;
  spec: boolean;
  /**
   * true when the worn weapon and the animation agree on one of Blert's attacks; false when only one of them matched
   * (a weapon Blert names with an animation it doesn't, or an animation Blert knows from another weapon)
   */
  sure: boolean;
}

const UNKNOWN = /^UNKNOWN/;

const STYLE: Record<AttackDef["category"], Style> = { MELEE: "melee", RANGED: "ranged", MAGIC: "magic" };

/**
 * The player's attacks: each start of an attack animation, from the recording's `anim` lines and from the per-tick
 * snapshots (an animation that starts again before it has ended, a blowpipe's or darts', writes no new `anim` line:
 * only its frames start over), one per tick. Each is named from Blert's table by the worn weapon and the animation together.
 */
export function findAttacks(f: Fight): Attack[] {
  // (each start: its tick, its animation, and whether it was only the frames starting over, with no anim line)
  const starts = new Map<number, { anim: number; reset: boolean }>();
  for (const a of f.anims) if (a.who === ME && BY_ANIM.has(a.anim)) starts.set(a.t, { anim: a.anim, reset: false });
  const { anim, animFrame } = f.me;
  for (let t = 0; t < f.ticks; t++) {
    const a = anim[t];
    if (a < 0 || !BY_ANIM.has(a) || animFrame[t] < 0 || starts.has(t) || starts.has(t - 1)) continue;
    const fresh = t === 0 ? animFrame[t] <= 1 : anim[t - 1] !== a;
    const reset = t > 0 && anim[t - 1] === a && animFrame[t] < animFrame[t - 1];
    if (fresh || reset) starts.set(t, { anim: a, reset: !fresh });
  }
  const out: Attack[] = [];
  for (const t of [...starts.keys()].sort((x, y) => x - y)) {
    const { anim: an, reset } = starts.get(t)!;
    // Frames starting over with no anim line: a weapon fast enough to attack again while its animation still plays
    // (a blowpipe, darts) writes none, so that's a new attack once the last one's cooldown has passed (less the
    // recorder's tick of slack). Sooner, it's the animation looping, unless Blert calls it continuous.
    const last = out[out.length - 1];
    if (reset && last && !CONTINUOUS.has(an) && t - last.t < last.cooldown - 1) continue;
    const weapon = weaponAt(f, t);
    const specUsed = t > 0 && f.me.spec[Math.min(f.ticks - 1, t + 1)] < f.me.spec[t - 1];
    const byAnim = BY_ANIM.get(an) ?? [];
    // (Blert's UNKNOWN_ entries are its own guesses by animation, listed under weapon -1: never a match)
    const both = byAnim.filter((d) => d.weaponIds.includes(weapon) && !UNKNOWN.test(d.name));
    let def: AttackDef | undefined;
    let sure = false;
    if (both.length) {
      def = pick(both, specUsed);
      sure = true;
    } else if (BY_WEAPON.has(weapon)) {
      def = pick(BY_WEAPON.get(weapon)!, specUsed);
    } else {
      // the animation alone: Blert's own guess for it where it has one, whose cooldown of 0 counts no tick lost on a guess
      def = byAnim.find((d) => UNKNOWN.test(d.name)) ?? pick(byAnim, specUsed);
    }
    if (!def) continue;
    const spec = !!def.specCost || (specUsed && /SPEC/.test(def.name));
    const itemName = f.itemNames[weapon];
    out.push({
      t,
      anim: an,
      weapon,
      name: (itemName || pretty(def.name.replace(/_(AUTO|SPEC)$/, ""))) + (spec ? " special" : ""),
      kind: def.name,
      style: STYLE[def.category] ?? "unknown",
      cooldown: def.cooldown,
      spec,
      sure,
    });
  }
  return out;
}

// (a special attack's definition where the bar just dropped, else the plain one)
function pick(defs: AttackDef[], specUsed: boolean): AttackDef | undefined {
  const spec = defs.find((d) => d.specCost);
  const plain = defs.find((d) => !d.specCost && d.cooldown > 0) ?? defs.find((d) => !d.specCost) ?? defs[0];
  return specUsed && spec ? spec : plain;
}

const pretty = (s: string) => s.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** Attacks counted by name, the most first. */
export function attackCounts(attacks: Attack[]): { name: string; n: number; sure: boolean }[] {
  const m = new Map<string, { name: string; n: number; sure: boolean }>();
  for (const a of attacks) {
    const e = m.get(a.name) ?? m.set(a.name, { name: a.name, n: 0, sure: true }).get(a.name)!;
    e.n++;
    if (!a.sure) e.sure = false;
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}
