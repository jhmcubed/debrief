import { BAR_TYPES, HEAL_TYPES, HP_TYPES, READ_KINDS, type Line, type MeSnap, type Ref } from "./lines";

/**
 * A recording read into what Debrief studies: the player's own state as columns, one value a tick (typed arrays, so a
 * 10,000-tick raid is a few hundred KB and crosses from the worker without copying object by object), the NPCs that
 * took part in the fight, and the events that matter, each with its tick.
 *
 * Who is written as a number throughout: an NPC's scene index (0 and up), ME (-1) or A_PLAYER (-2, another player;
 * their names are stripped from recordings before they go up).
 */
export const ME = -1;
export const A_PLAYER = -2;
export const NOBODY = -3;

export interface Header {
  label: string;
  player: string;
  startedMs: number;
  revision: number;
  recorderVersion: string;
}

export interface MeColumns {
  hp: Int16Array;
  hpMax: Int16Array;
  pray: Int16Array;
  prayMax: Int16Array;
  /** special attack energy, 0 to 100 (%) */
  spec: Int16Array;
  x: Int32Array;
  y: Int32Array;
  /** the player's animation (-1 none) and its frame */
  anim: Int32Array;
  animFrame: Int16Array;
  /** the prayers on, as bits over Fight.prayerNames */
  prayers: Uint32Array;
  /** whom the player is interacting with: an NPC's index, A_PLAYER, or NOBODY */
  target: Int32Array;
  /** the combat tab's attack style (0 to 3) */
  style: Int8Array;
}

/** An NPC that took part: hit, hitting, targeted, firing or fired at. Its columns cover its ticks from..to. */
export interface Foe {
  index: number;
  /** its main id (the one it held longest) and every id it changed through */
  id: number;
  ids: number[];
  name: string;
  from: number;
  to: number;
  diedAt: number | null;
  /** the health bar's ratio, 0 to 1, NaN while no bar shows (or out of sight) */
  hp: Float32Array;
  x: Int32Array;
  y: Int32Array;
  anim: Int32Array;
  /** 1 while in sight */
  seen: Uint8Array;
}

export interface Hit {
  t: number;
  /** who the hitsplat is on */
  on: number;
  amount: number;
  type: number;
  mine: boolean;
  heal: boolean;
  /** it took hitpoints (HP_TYPES): the only hits counted as damage */
  hp: boolean;
  /** it was to a shield or another bar (BAR_TYPES), counted on its own */
  bar: boolean;
}

export interface Anim {
  t: number;
  who: number;
  anim: number;
}

export interface Chat {
  t: number;
  type: string;
  text: string;
}

export interface Say {
  t: number;
  who: number;
  text: string;
}

export interface Death {
  t: number;
  who: number;
}

export interface Worn {
  t: number;
  /** item id per slot (-1 empty) */
  items: number[];
}

export interface Stat {
  t: number;
  skill: string;
  xp: number;
}

export interface Mark {
  t: number;
  kind: string;
}

export interface Proj {
  t: number;
  id: number;
  from: number;
  to: number;
}

export interface Fight {
  header: Header;
  /** how many ticks: 0 .. ticks-1 */
  ticks: number;
  me: MeColumns;
  foes: Foe[];
  hits: Hit[];
  anims: Anim[];
  chats: Chat[];
  says: Say[];
  deaths: Death[];
  worn: Worn[];
  stats: Stat[];
  marks: Mark[];
  projs: Proj[];
  itemNames: Record<number, string>;
  npcNames: Record<number, string>;
  prayerNames: string[];
  end: { t: number; reason: string } | null;
}

const who = (r: Ref | null | undefined): number =>
  !r ? NOBODY : r.k === "me" ? ME : r.k === "npc" ? r.i : A_PLAYER;

interface TickRow {
  t: number;
  me: MeSnap | null;
  style: number;
}

interface Seen {
  t: number[];
  x: number[];
  y: number[];
  a: number[];
  hp: number[];
  ids: Map<number, number>;
}

/**
 * Reads lines one at a time (as they stream in), then works out the Fight. Kept free of the DOM and of React so it runs
 * in the worker, in Node for the tests, and on the main thread where there's no worker.
 */
export class FightBuilder {
  private header: Header = { label: "", player: "", startedMs: 0, revision: 0, recorderVersion: "" };
  private maxT = 0;
  private tickLines: TickRow[] = [];
  private seen = new Map<number, Seen>();
  private hits: Hit[] = [];
  private anims: Anim[] = [];
  private chats: Chat[] = [];
  private says: Say[] = [];
  private deaths: Death[] = [];
  private worn: Worn[] = [];
  private stats: Stat[] = [];
  private marks: Mark[] = [];
  private projs: Proj[] = [];
  private itemNames: Record<number, string> = {};
  private npcNames: Record<number, string> = {};
  private targetsOfMe = new Set<number>();
  private end: Fight["end"] = null;
  lines = 0;

  /** One line of the file. Lines of kinds Debrief doesn't read are passed over without being parsed. */
  feedText(text: string): void {
    if (!text) return;
    // ("e":"<kind>" sits near the start of every line: skip the ones not read before paying for JSON.parse)
    const at = text.indexOf('"e":');
    if (at >= 0) {
      const q = text.indexOf('"', at + 4);
      const q2 = q >= 0 ? text.indexOf('"', q + 1) : -1;
      if (q >= 0 && q2 > q && !READ_KINDS.has(text.slice(q + 1, q2) as Line["e"])) {
        this.noteT(text);
        return;
      }
    }
    let o: Line;
    try {
      o = JSON.parse(text) as Line;
    } catch {
      return; // (a crash's half line)
    }
    this.feed(o);
  }

  private noteT(text: string): void {
    const m = /^\{\s*"t"\s*:\s*(\d+)/.exec(text);
    if (m) this.maxT = Math.max(this.maxT, +m[1]);
  }

  feed(o: Line): void {
    this.lines++;
    const t = o.t | 0;
    if (t > this.maxT) this.maxT = t;
    switch (o.e) {
      case "header":
        this.header = {
          label: o.label || o.area || "",
          player: o.player || "",
          startedMs: o.startedMs || 0,
          revision: o.revision || 0,
          recorderVersion: o.recorderVersion || "",
        };
        break;
      case "tick": {
        this.tickLines[t] = { t, me: o.me || null, style: o.ui?.style ?? -1 };
        const mine = o.me?.int;
        if (mine && mine.k === "npc") this.targetsOfMe.add(mine.i);
        for (const n of o.npcs || []) {
          if (n.who.k !== "npc") continue;
          let s = this.seen.get(n.who.i);
          if (!s) this.seen.set(n.who.i, (s = { t: [], x: [], y: [], a: [], hp: [], ids: new Map() }));
          s.t.push(t);
          s.x.push(n.x);
          s.y.push(n.y);
          s.a.push(n.a);
          s.hp.push(n.hp && n.hp[1] > 0 ? n.hp[0] / n.hp[1] : NaN);
          s.ids.set(n.who.id, (s.ids.get(n.who.id) || 0) + 1);
          if (n.int && n.int.k === "me") this.targetsOfMe.add(n.who.i);
        }
        break;
      }
      case "anim": {
        const w = who(o.who);
        if (w !== A_PLAYER && w !== NOBODY) this.anims.push({ t, who: w, anim: o.a });
        break;
      }
      case "hit":
        this.hits.push({ t, on: who(o.who), amount: o.amount | 0, type: o.type, mine: !!o.mine, heal: HEAL_TYPES.has(o.type), hp: HP_TYPES.has(o.type), bar: BAR_TYPES.has(o.type) });
        break;
      case "chat":
        this.chats.push({ t, type: o.type || "", text: o.text || "" });
        break;
      case "say":
        this.says.push({ t, who: who(o.who), text: o.text || "" });
        break;
      case "death":
        this.deaths.push({ t, who: who(o.who) });
        break;
      case "items":
        if (o.which === "worn") this.worn.push({ t, items: (o.items || []).map((p) => (p && p[0] >= 0 ? p[0] : -1)) });
        break;
      case "itemdef":
        this.itemNames[o.id] = o.name;
        break;
      case "npcdef":
        if (o.def) this.npcNames[o.def.id] = o.def.name;
        break;
      case "npc_changed":
        break;
      case "stat":
        if (typeof o.xp === "number") this.stats.push({ t, skill: o.skill, xp: o.xp });
        break;
      case "mark":
        this.marks.push({ t, kind: o.kind });
        break;
      case "proj": {
        const from = who(o.from), to = who(o.to);
        this.projs.push({ t, id: o.id, from, to });
        if (to === ME && from >= 0) this.targetsOfMe.add(from);
        break;
      }
      case "end":
        this.end = { t, reason: o.reason || "" };
        if (o.ticks) this.maxT = Math.max(this.maxT, o.ticks - 1);
        break;
    }
  }

  finish(): Fight {
    const n = this.maxT + 1;
    const prayerNames: string[] = [];
    const prayerBit = new Map<string, number>();
    const me: MeColumns = {
      hp: new Int16Array(n),
      hpMax: new Int16Array(n),
      pray: new Int16Array(n),
      prayMax: new Int16Array(n),
      spec: new Int16Array(n),
      x: new Int32Array(n),
      y: new Int32Array(n),
      anim: new Int32Array(n).fill(-1),
      animFrame: new Int16Array(n).fill(-1),
      prayers: new Uint32Array(n),
      target: new Int32Array(n).fill(NOBODY),
      style: new Int8Array(n).fill(-1),
    };
    // (a tick the file lacks borrows the one before it, as outside.wiki's replay does, so a lane never falls to nothing)
    let last: TickRow | null = null;
    for (let t = 0; t < n; t++) {
      const L: TickRow | null = this.tickLines[t] || last;
      if (!L) continue;
      last = L;
      const m = L.me;
      me.style[t] = L.style;
      if (!m) continue;
      me.hp[t] = m.hpNow | 0;
      me.hpMax[t] = m.hpMax | 0;
      me.pray[t] = m.prayNow | 0;
      me.prayMax[t] = m.prayMax | 0;
      me.spec[t] = Math.round((m.spec | 0) / 10);
      me.x[t] = m.x | 0;
      me.y[t] = m.y | 0;
      // (a borrowed tick holds its pose, not a new start of its animation)
      me.anim[t] = this.tickLines[t] ? m.a : -1;
      me.animFrame[t] = this.tickLines[t] ? m.af : -1;
      me.target[t] = who(m.int);
      let bits = 0;
      for (const p of m.prayers || []) {
        let b = prayerBit.get(p);
        if (b === undefined) {
          if (prayerNames.length >= 32) continue;
          b = prayerNames.length;
          prayerNames.push(p);
          prayerBit.set(p, b);
        }
        bits |= 1 << b;
      }
      me.prayers[t] = bits >>> 0;
    }

    // Who took part: hit (by anyone: a raid's bosses take other players' hits too), hitting or targeting the player,
    // targeted by them, or firing at them.
    const involved = new Set<number>(this.targetsOfMe);
    for (const h of this.hits) if (h.on >= 0) involved.add(h.on);
    for (const d of this.deaths) if (d.who >= 0 && this.hits.some((h) => h.on === d.who)) involved.add(d.who);

    const foes: Foe[] = [];
    for (const index of involved) {
      const s = this.seen.get(index);
      if (!s || !s.t.length) continue;
      const from = s.t[0], to = s.t[s.t.length - 1], len = to - from + 1;
      const f: Foe = {
        index,
        id: -1,
        ids: [...s.ids.keys()],
        name: "",
        from,
        to,
        diedAt: null,
        hp: new Float32Array(len).fill(NaN),
        x: new Int32Array(len),
        y: new Int32Array(len),
        anim: new Int32Array(len).fill(-1),
        seen: new Uint8Array(len),
      };
      let best = -1;
      for (const [id, count] of s.ids) if (count > best) ((best = count), (f.id = id));
      f.name = this.npcNames[f.id] || `npc ${f.id}`;
      for (let k = 0; k < s.t.length; k++) {
        const i = s.t[k] - from;
        f.hp[i] = s.hp[k];
        f.x[i] = s.x[k];
        f.y[i] = s.y[k];
        f.anim[i] = s.a[k];
        f.seen[i] = 1;
      }
      const death = this.deaths.find((d) => d.who === index);
      if (death) f.diedAt = death.t;
      foes.push(f);
    }
    foes.sort((a, b) => a.from - b.from || a.index - b.index);

    // (only the involved NPCs' animations are kept: the rest are bystanders)
    const anims = this.anims.filter((a) => a.who === ME || involved.has(a.who));

    return {
      header: this.header,
      ticks: n,
      me,
      foes,
      hits: this.hits,
      anims,
      chats: this.chats,
      says: this.says.filter((s) => s.who === ME || involved.has(s.who)),
      deaths: this.deaths.filter((d) => d.who === ME || involved.has(d.who)),
      worn: this.worn,
      stats: this.stats,
      marks: this.marks,
      projs: this.projs.filter((p) => p.from === ME || p.to === ME),
      itemNames: this.itemNames,
      npcNames: this.npcNames,
      prayerNames,
      end: this.end,
    };
  }
}

/** The foe's value at tick t, or undefined outside its ticks. */
export function foeIndexAt(f: Foe, t: number): number {
  const i = Math.floor(t) - f.from;
  return i >= 0 && i < f.hp.length ? i : -1;
}

/** The weapon worn at tick t (the last worn line at or before it), or -1. */
export function weaponAt(fight: Fight, t: number, slot = 3): number {
  let w = -1;
  for (const line of fight.worn) {
    if (line.t > t) break;
    w = line.items[slot] ?? -1;
  }
  return w;
}

/** The prayers on at tick t, by name. */
export function prayersAt(fight: Fight, t: number): string[] {
  const bits = fight.me.prayers[Math.max(0, Math.min(fight.ticks - 1, Math.floor(t)))];
  return fight.prayerNames.filter((_, b) => bits & (1 << b));
}
