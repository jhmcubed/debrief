import { ME, A_PLAYER, type Fight, type Foe } from "../recording/fight";
import { findPhases, type Phase } from "./phases";
import { attackCounts, findAttacks, type Attack } from "./attacks";
import { damage, foesOfNote, lostTicks, mainFoe, type Damage, type LostTicks } from "./combat";
import { clean, fromChats, mainKill, type Kill, type Times } from "./times";

export type LogKind = "attack" | "dealt" | "taken" | "foe" | "prayer" | "gear" | "death" | "chat" | "split";

export const LOG_KINDS: { kind: LogKind; label: string }[] = [
  { kind: "attack", label: "attacks" },
  { kind: "dealt", label: "dealt" },
  { kind: "taken", label: "taken" },
  { kind: "foe", label: "foes" },
  { kind: "prayer", label: "prayers" },
  { kind: "gear", label: "gear" },
  { kind: "death", label: "deaths" },
  { kind: "split", label: "splits" },
  { kind: "chat", label: "chat" },
];

export interface LogRow {
  t: number;
  kind: LogKind;
  text: string;
}

/** Everything worked out from one fight, once, for every view to read. */
export interface Study {
  /** what the fight is called: its kill line's boss (a raid's whole run), else the recording's label, else its main foe */
  name: string;
  fight: Fight;
  times: Times;
  kill: Kill | null;
  attacks: Attack[];
  counts: { name: string; n: number; sure: boolean }[];
  lost: LostTicks;
  damage: Damage;
  main: Foe | null;
  foes: Foe[];
  log: LogRow[];
  /** the fight's length in ticks: to the kill's line, else to the main foe's death, else the recording's end */
  length: number;
  /** where the game's own timer began: the kill line's tick less its time (a tick before the recording, at times), or null */
  start: number | null;
  /** the boss's phases, from its own lines (only bosses whose lines are known) */
  phases: Phase[];
}

export function study(fight: Fight): Study {
  const times = fromChats(fight.chats, fight.ticks - 1);
  const attacks = findAttacks(fight);
  const lost = lostTicks(fight, attacks, times.splits);
  const dmg = damage(fight);
  const kill = mainKill(times);
  const main = mainFoe(fight, dmg, kill?.boss ?? null);
  const foes = foesOfNote(fight, dmg);
  const length = kill ? kill.t : main?.diedAt ?? fight.ticks - 1;
  const name = kill?.boss || fight.header.label || main?.name || "a fight";
  const start = kill ? kill.t - Math.round(kill.sec / 0.6) : null;
  return {
    name,
    fight,
    times,
    kill,
    attacks,
    counts: attackCounts(attacks),
    lost,
    damage: dmg,
    main,
    foes,
    log: buildLog(fight, attacks, times, main),
    length,
    start,
    phases: findPhases(fight, main, name, start, length),
  };
}

const PRAYER_WORDS: Record<string, string> = {
  PROTECT_FROM_MAGIC: "protect from magic",
  PROTECT_FROM_MISSILES: "protect from missiles",
  PROTECT_FROM_MELEE: "protect from melee",
};
const prayerName = (p: string) => PRAYER_WORDS[p] ?? p.toLowerCase().replace(/_/g, " ");

/** The tick log: every line worth reading, in tick order, each with its kind for the filters. */
export function buildLog(f: Fight, attacks: Attack[], times: Times, main: Foe | null): LogRow[] {
  const rows: LogRow[] = [];
  const nameOf = (who: number) => {
    if (who === ME) return "you";
    if (who === A_PLAYER) return "a player";
    const foe = f.foes.find((x) => x.index === who);
    return foe ? foe.name : "an npc";
  };
  for (const a of attacks) rows.push({ t: a.t, kind: "attack", text: a.name + (a.sure ? "" : " (?)") });
  for (const h of f.hits) {
    if (h.bar && h.mine && h.on >= 0) rows.push({ t: h.t, kind: "dealt", text: `${h.amount} on ${nameOf(h.on)}'s shield` });
    if (!h.hp) continue;
    if (h.on === ME) rows.push({ t: h.t, kind: "taken", text: `took ${h.amount}` });
    else if (h.mine && h.on >= 0) rows.push({ t: h.t, kind: "dealt", text: `${h.amount} on ${nameOf(h.on)}` });
  }
  if (main) {
    for (const a of f.anims) if (a.who === main.index && a.anim >= 0) rows.push({ t: a.t, kind: "foe", text: `${main.name}: animation ${a.anim}` });
  }
  for (const s of f.says) if (s.who !== ME) rows.push({ t: s.t, kind: "foe", text: `${nameOf(s.who)}: "${s.text}"` });
  // prayers switched on and off
  for (let t = 1; t < f.ticks; t++) {
    const was = f.me.prayers[t - 1],
      now = f.me.prayers[t];
    if (was === now) continue;
    const on: string[] = [],
      off: string[] = [];
    f.prayerNames.forEach((p, b) => {
      const bit = 1 << b;
      if (now & bit && !(was & bit)) on.push(prayerName(p));
      if (was & bit && !(now & bit)) off.push(prayerName(p));
    });
    if (on.length) rows.push({ t, kind: "prayer", text: "on: " + on.join(", ") });
    if (off.length) rows.push({ t, kind: "prayer", text: "off: " + off.join(", ") });
  }
  // the weapon changed
  let weapon = -2;
  for (const w of f.worn) {
    const id = w.items[3] ?? -1;
    if (id !== weapon) {
      if (weapon !== -2) rows.push({ t: w.t, kind: "gear", text: id >= 0 ? `wielded ${f.itemNames[id] ?? "item " + id}` : "weapon off" });
      weapon = id;
    }
  }
  for (const d of f.deaths) rows.push({ t: d.t, kind: "death", text: d.who === ME ? "you died" : `${nameOf(d.who)} died` });
  for (const s of times.splits) {
    rows.push({ t: s.from, kind: "split", text: `${s.name} begins` });
    rows.push({ t: s.to, kind: "split", text: `${s.name} done${s.time ? " in " + s.time : ""}${s.best ? " (best)" : ""}` });
  }
  for (const c of f.chats) {
    if (c.type === "NPC_SAY" || c.type === "PUBLICCHAT" || c.type === "FRIENDSCHAT" || c.type === "CLAN_CHAT") continue;
    const text = clean(c.text);
    if (text) rows.push({ t: c.t, kind: "chat", text });
  }
  rows.sort((a, b) => a.t - b.t);
  return rows;
}
