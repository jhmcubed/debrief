import { TICK_ATTACK, TICK_COOLDOWN, TICK_LOST, TICK_NO_TARGET } from "../analysis/combat";
import type { Study } from "../analysis/study";
import { clock } from "../analysis/times";
import { ME, foeIndexAt } from "../recording/fight";
import { COLORS, barLane, curveLane, markLane, rowsLane, spanLane, stateLane, type Lane, type Span } from "../timeline/lanes";

const STYLE_COLOR = { melee: COLORS.red, ranged: COLORS.lime, magic: COLORS.sky, unknown: COLORS.dim } as const;

const OVERHEADS: Record<string, { label: string; color: string }> = {
  PROTECT_FROM_MAGIC: { label: "magic", color: COLORS.sky },
  PROTECT_FROM_MISSILES: { label: "missiles", color: COLORS.lime },
  PROTECT_FROM_MELEE: { label: "melee", color: COLORS.red },
  SMITE: { label: "smite", color: COLORS.amber },
  REDEMPTION: { label: "redemption", color: COLORS.amber },
  RETRIBUTION: { label: "retribution", color: COLORS.amber },
};

// (each of a boss's animations its own colour, the same in every fight)
const PALETTE = [COLORS.pink, COLORS.amber, COLORS.violet, COLORS.sky, COLORS.teal, "#ff8a5c", "#7cf2c4", "#f0f"];
export const animColor = (anim: number) => PALETTE[Math.abs(anim * 2654435761) % PALETTE.length];

/** The fight's lanes, top to bottom: what the game did, what the player did, how they held up. */
export function fightLanes(s: Study): Lane[] {
  const f = s.fight;
  const lanes: Lane[] = [];

  if (s.times.splits.length) {
    lanes.push(
      spanLane({
        id: "splits",
        label: "splits",
        spans: s.times.splits.map((x, i) => ({
          from: x.from,
          to: x.to,
          label: x.name + (x.time ? " " + x.time : ""),
          color: i % 2 ? COLORS.teal : COLORS.violet,
        })),
      }),
    );
  }

  if (s.foes.length) {
    lanes.push(
      rowsLane({
        id: "foes",
        label: "foes",
        rows: s.foes.map((foe) => {
          // (a health bar hides when nothing's hit it lately: the last one seen holds until the next)
          const values = new Float32Array(foe.hp.length);
          let last = NaN;
          for (let i = 0; i < foe.hp.length; i++) {
            if (!foe.seen[i]) last = NaN;
            else if (!Number.isNaN(foe.hp[i])) last = foe.hp[i];
            values[i] = last;
          }
          return { label: foe.name, from: foe.from, values, present: foe.seen, endAt: foe.diedAt, color: foe === s.main ? COLORS.pink : "#c77dff" };
        }),
        describe: (t) => {
          const here = s.foes
            .map((foe) => {
              const i = foeIndexAt(foe, t);
              if (i < 0 || !foe.seen[i]) return null;
              const hp = foe.hp[i];
              return `${foe.name}${Number.isNaN(hp) ? "" : " " + Math.round(hp * 100) + "%"}`;
            })
            .filter(Boolean);
          return here.length ? here.join(", ") : null;
        },
      }),
    );
  }

  if (s.main) {
    const main = s.main;
    const counts = new Map<number, number>();
    for (const a of f.anims) if (a.who === main.index && a.anim >= 0) counts.set(a.anim, (counts.get(a.anim) || 0) + 1);
    lanes.push(
      markLane({
        id: "foe-moves",
        label: `${main.name.toLowerCase()} moves`,
        marks: f.anims
          .filter((a) => a.who === main.index && a.anim >= 0)
          .map((a) => ({ t: a.t, color: animColor(a.anim), label: `animation ${a.anim} (${counts.get(a.anim)}× in all)` })),
      }),
    );
  }

  lanes.push(
    markLane({
      id: "attacks",
      label: "your attacks",
      marks: s.attacks.map((a) => ({
        t: a.t,
        color: a.spec ? COLORS.amber : STYLE_COLOR[a.style],
        weight: a.sure ? 1 : 0.55,
        label: a.name + (a.sure ? "" : " (weapon and animation don't agree)"),
      })),
    }),
  );

  lanes.push(
    stateLane({
      id: "ticks",
      label: "lost ticks",
      states: s.lost.state,
      colors: { [TICK_ATTACK]: COLORS.lime, [TICK_COOLDOWN]: "rgba(185,255,0,0.18)", [TICK_LOST]: COLORS.pink, [TICK_NO_TARGET]: "rgba(255,255,255,0.16)" },
      priority: [TICK_LOST, TICK_ATTACK, TICK_NO_TARGET, TICK_COOLDOWN],
      describe: (t) =>
        ({ [TICK_ATTACK]: "attack", [TICK_COOLDOWN]: "weapon cooling down", [TICK_LOST]: "lost: ready, target alive, no attack", [TICK_NO_TARGET]: "ready, nothing to hit" } as Record<number, string>)[
          s.lost.state[t]
        ] ?? null,
    }),
  );

  lanes.push(barLane({ id: "dealt", label: "you dealt", values: s.damage.dealt, color: COLORS.lime }));
  if (s.damage.barTotal) lanes.push(barLane({ id: "shield", label: "to a shield", values: s.damage.bar, color: COLORS.sky }));
  lanes.push(barLane({ id: "taken", label: "you took", values: s.damage.taken, color: COLORS.red }));
  lanes.push(curveLane({ id: "hp", label: "hitpoints", values: f.me.hp, max: f.me.hpMax, color: COLORS.red, fill: true }));
  lanes.push(curveLane({ id: "prayer", label: "prayer", values: f.me.pray, max: f.me.prayMax, color: COLORS.sky, fill: true, height: 24 }));

  // the overhead prayers held, as spans
  const spans: Span[] = [];
  f.prayerNames.forEach((p, b) => {
    const o = OVERHEADS[p];
    if (!o) return;
    let from = -1;
    for (let t = 0; t <= f.ticks; t++) {
      const on = t < f.ticks && (f.me.prayers[t] & (1 << b)) !== 0;
      if (on && from < 0) from = t;
      if (!on && from >= 0) {
        spans.push({ from, to: t - 1, label: o.label, color: o.color });
        from = -1;
      }
    }
  });
  if (spans.length) lanes.push(spanLane({ id: "overheads", label: "overheads", spans, height: 18 }));

  const clicks = f.marks.map((m) => ({ t: m.t, color: m.kind === "walk" ? COLORS.faint : COLORS.dim, weight: m.kind === "walk" ? 0.5 : 0.9, label: m.kind }));
  if (clicks.length) lanes.push(markLane({ id: "clicks", label: "clicks", marks: clicks, height: 16 }));

  return lanes;
}

/** "tick 120 · 1:12.00": the readout's first line. */
export const tickTitle = (t: number) => `tick ${t} · ${clock(t)}`;

/** The ruler's labels: whole seconds of game time. */
export const rulerFormat = (t: number) => {
  const s = Math.round(t * 0.6);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Ticks where something the player would jump to happened. */
export function jumps(s: Study) {
  const lost: number[] = [];
  for (let t = 0; t < s.lost.state.length; t++) if (s.lost.state[t] === TICK_LOST && s.lost.state[t - 1] !== TICK_LOST) lost.push(t);
  const myDeath = s.fight.deaths.find((d) => d.who === ME)?.t ?? null;
  return { lost, myDeath };
}
