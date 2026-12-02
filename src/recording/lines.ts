/**
 * The lines of an Encounter Recorder recording (format 6, as the Outside plugin writes it: outside-plugin's
 * Encounters.java and EncounterSnap.java), typed for the fields Debrief reads. A recording is gzipped JSON Lines; every
 * line has `t` (the recording's tick when it was written), `c` (the client's cycle, 20 ms) and `e` (its kind). Kinds
 * Debrief doesn't read are skipped as they stream past.
 */

/** Who a line is about: the player recording, an NPC by its scene index, or another player (names stripped). */
export type Ref = { k: "me" } | { k: "npc"; i: number; id: number } | { k: "player"; i: number };

interface Base {
  t: number;
  c: number;
}

export interface HeaderLine extends Base {
  e: "header";
  format?: number;
  label?: string;
  player?: string;
  area?: string;
  startedMs?: number;
  revision?: number;
  recorder?: string;
  recorderVersion?: string;
  automatic?: boolean;
}

/** An actor as a tick sees it (EncounterSnap.actor). */
export interface ActorSnap {
  who: Ref;
  x: number;
  y: number;
  /** the actor's animation, -1 for none, and its frame */
  a: number;
  af: number;
  /** the health bar, [ratio, scale], when one is showing */
  hp?: [number, number];
  /** whom it's interacting with */
  int?: Ref | null;
}

export interface MeSnap extends ActorSnap {
  hpNow: number;
  hpMax: number;
  prayNow: number;
  prayMax: number;
  run: number;
  /** special attack energy, 0 to 1000 */
  spec: number;
  /** the prayers on, by RuneLite's Prayer names ("PROTECT_FROM_MAGIC", "RIGOUR") */
  prayers?: string[];
}

export interface TickLine extends Base {
  e: "tick";
  abs?: number;
  ms?: number;
  me?: MeSnap;
  ui?: { style?: number; weaponType?: number; spellbook?: number };
  npcs?: ActorSnap[];
}

export interface AnimLine extends Base {
  e: "anim";
  who: Ref;
  a: number;
}

export interface HitLine extends Base {
  e: "hit";
  /** the one the hitsplat is on */
  who: Ref;
  /** RuneLite's HitsplatID: 16 damage on me / by me, 12 a block, 6 a heal, 17 and 13 others' (HP_TYPES) */
  type: number;
  amount: number;
  /** the hitsplat is the player's own (dealt by them, or taken by them) */
  mine: boolean;
  others: boolean;
}

export interface ChatLine extends Base {
  e: "chat";
  type?: string;
  text: string;
}

export interface SayLine extends Base {
  e: "say";
  who: Ref;
  text: string;
}

export interface DeathLine extends Base {
  e: "death";
  who: Ref;
}

export interface ItemsLine extends Base {
  e: "items";
  which: string;
  /** [item id, quantity] per slot, -1 for an empty slot */
  items: [number, number][];
}

export interface ItemDefLine extends Base {
  e: "itemdef";
  id: number;
  name: string;
}

export interface NpcDefLine extends Base {
  e: "npcdef";
  def: { id: number; name: string; size?: number; level?: number };
}

export interface NpcChangedLine extends Base {
  e: "npc_changed";
  who: Ref;
  from: number;
}

export interface StatLine extends Base {
  e: "stat";
  skill: string;
  xp?: number;
  level?: number;
  boosted?: number;
}

export interface MarkLine extends Base {
  e: "mark";
  kind: string;
  target?: Ref;
}

export interface ProjLine extends Base {
  e: "proj";
  id: number;
  from?: Ref | null;
  to?: Ref | null;
}

export interface GfxLine extends Base {
  e: "gfx";
  id: number;
}

export interface LootLine extends Base {
  e: "loot";
}

export interface EndLine extends Base {
  e: "end";
  reason?: string;
  ticks?: number;
}

export type Line =
  | HeaderLine
  | TickLine
  | AnimLine
  | HitLine
  | ChatLine
  | SayLine
  | DeathLine
  | ItemsLine
  | ItemDefLine
  | NpcDefLine
  | NpcChangedLine
  | StatLine
  | MarkLine
  | ProjLine
  | GfxLine
  | LootLine
  | EndLine;

/** The kinds Debrief reads; every other line is skipped before it's parsed. */
export const READ_KINDS = new Set<Line["e"]>([
  "header",
  "tick",
  "anim",
  "hit",
  "chat",
  "say",
  "death",
  "items",
  "itemdef",
  "npcdef",
  "npc_changed",
  "stat",
  "mark",
  "proj",
  "end",
]);

/** RuneLite's hitsplat ids that are heals, not damage. */
export const HEAL_TYPES = new Set([6]);

/**
 * RuneLite's hitsplat ids (net.runelite.api.HitsplatID) that take hitpoints: blocks (a 0) and damage, the player's own
 * and others', a max hit, and poison, venom, bleed and burn. Not the coloured ones (cyan, orange, yellow, white: a
 * shield's or another bar's), poise, prayer drain or sanity, whose numbers aren't health: a cyan max hit can read 7610.
 */
export const HP_TYPES = new Set([12, 13, 16, 17, 43, 5, 65, 67, 74]);

/**
 * The coloured hitsplats and poise: damage to a bar that isn't hitpoints (a shield's cyan, like the Nightmare's, which
 * is most of the fight there). Counted on their own, never as hitpoints: their numbers run to thousands.
 */
export const BAR_TYPES = new Set([18, 19, 20, 21, 22, 23, 24, 25, 44, 45, 46, 47, 53, 54, 55]);

/** The worn container's weapon slot (EquipmentInventorySlot.WEAPON). */
export const WEAPON_SLOT = 3;
