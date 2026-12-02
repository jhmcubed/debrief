import type { Fight, Foe } from "../recording/fight";

/**
 * A boss's phases, from what it shouts as each begins: the game's own marks, the same in every kill, so two kills can
 * be lined up phase by phase. Only bosses whose lines have been read in real recordings are here.
 */
interface PhaseTable {
  boss: RegExp;
  /** the phase the fight opens in, before the first line (its own line can come before the recording starts) */
  first: string;
  /** a line, as the game writes it, and the phase it begins */
  lines: [string, string][];
}

const TABLES: PhaseTable[] = [
  {
    // Nex (read in sburb's kills, 12/2026): each of the five phases, and each of her four guards called at its end
    boss: /^Nex$/i,
    first: "smoke",
    lines: [
      ["Fill my soul with smoke!", "smoke"],
      ["Fumus, don't fail me!", "Fumus"],
      ["Darken my shadow!", "shadow"],
      ["Umbra, don't fail me!", "Umbra"],
      ["Flood my lungs with blood!", "blood"],
      ["Cruor, don't fail me!", "Cruor"],
      ["Infuse me with the power of ice!", "ice"],
      ["Glacies, don't fail me!", "Glacies"],
      ["NOW, THE POWER OF ZAROS!", "Zaros"],
    ],
  },
];

export interface Phase {
  name: string;
  from: number;
  /** its last tick */
  to: number;
  /** begun by the boss's line (false: the phase it opened in) */
  said: boolean;
}

/**
 * The boss's phases, each from its line to the tick before the next (the last to `end`). The opening phase runs from
 * `start` when the fight's start is known and the boss's first line isn't that phase's own.
 */
export function findPhases(f: Fight, boss: Foe | null, name: string, start: number | null, end: number): Phase[] {
  if (!boss) return [];
  const table = TABLES.find((x) => x.boss.test(name) || x.boss.test(boss.name));
  if (!table) return [];
  const byLine = new Map(table.lines);
  const begun: { name: string; t: number }[] = [];
  for (const s of f.says) {
    if (s.who !== boss.index) continue;
    const phase = byLine.get(s.text.trim());
    if (phase && begun[begun.length - 1]?.name !== phase) begun.push({ name: phase, t: s.t });
  }
  if (!begun.length) return [];
  const phases: Phase[] = [];
  if (begun[0].name !== table.first && start != null && start < begun[0].t)
    phases.push({ name: table.first, from: Math.max(0, start), to: begun[0].t - 1, said: false });
  begun.forEach((p, i) => phases.push({ name: p.name, from: p.t, to: (begun[i + 1]?.t ?? end + 1) - 1, said: true }));
  return phases;
}
