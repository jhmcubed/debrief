import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { clock } from "../src/analysis/times";
import { coach, compareKills, recapFacts, weaponName } from "../src/coach/coach";
import type { FightMeta } from "../src/relay";
import { Outside, OutsideError, bests, bossKey, debriefUrl, fightBoss, pageUrl, replayUrl, seconds, type Fetcher } from "./outside";

/**
 * The Outside MCP server's tools: outside.wiki's public encounters, personal bests and kill history for any MCP client
 * (Claude Desktop, Claude Code…), and Debrief's coach on any one fight, read tick by tick on this computer.
 *
 * Every tool is read-only but recap_encounter, which asks the relay for a recap written by a small model on Cloudflare's
 * free Workers AI from the coach's numbers.
 */

export const NAME = "outside";
export const VERSION = "0.1.0";

const READ = { readOnlyHint: true, openWorldHint: true } as const;

const ok = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 1) }] });
const fail = (e: unknown) => ({
  isError: true,
  content: [{ type: "text" as const, text: e instanceof OutsideError || e instanceof Error ? e.message : String(e) }],
});
const guard =
  <A>(f: (a: A) => Promise<unknown>) =>
  async (a: A) => {
    try {
      return ok(await f(a));
    } catch (e) {
      return fail(e);
    }
  };

const day = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";

/** A fight as a tool hands it back: what a person would want to know first, and where to open it. */
function encounter(channel: string, f: FightMeta) {
  const k = f.times?.find((x) => !("by" in x && (x as { by?: string }).by === "outside")) || f.times?.[0];
  return {
    id: f.id,
    boss: fightBoss(f),
    when: day(f.at),
    length: clock(f.ticks),
    died: f.died,
    kill_time: k?.time ?? null,
    personal_best: k ? (k.best ? "this one" : (k.pb ?? null)) : null,
    kill_count: (f as { kc?: number }).kc ?? null,
    damage: { dealt: f.dealt, taken: f.taken },
    trip: f.trip ? { kill: f.trip.no, ended: f.trip.end ?? null } : null,
    replay: replayUrl(channel, f.id),
    study: debriefUrl(channel, f.id),
  };
}

export function createServer(fetcher: Fetcher = fetch, relay?: string): McpServer {
  const out = new Outside(fetcher, relay);
  const server = new McpServer(
    { name: NAME, version: VERSION },
    {
      instructions:
        "Outside (outside.wiki) records Old School RuneScape boss fights tick by tick from players' RuneLite. Start with " +
        "find_player, then list_encounters or personal_bests. coach_encounter reads one recording and says where time " +
        "and hitpoints went; compare_encounters lines a kill up against another (by default the page's quickest of the " +
        "boss); practice_link gives the moment worth practising, on outside.wiki's replay, whose \"play from here\" " +
        "hands it to a fight simulator. One tick is 0.6 s. Quote the numbers the tools give; don't invent mechanics.",
    },
  );

  server.registerTool(
    "find_player",
    {
      title: "Find a player",
      description: "Find pages on outside.wiki by name (part of one is enough). Without a name, every open page.",
      inputSchema: { name: z.string().max(40).optional().describe("a player's name, or part of it") },
      annotations: READ,
    },
    guard(async ({ name }: { name?: string }) => {
      const want = (name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const pages = (await out.pages()).filter((p) => !want || (p.channel + (p.name || "")).toLowerCase().replace(/[^a-z0-9]/g, "").includes(want));
      return pages.slice(0, 50).map((p) => ({ player: p.channel, name: p.name || p.channel, transmitting: !!p.game, page: pageUrl(p.channel) }));
    }),
  );

  server.registerTool(
    "list_encounters",
    {
      title: "List a player's encounters",
      description: "A player's recorded boss fights on outside.wiki, newest first, with kill times, deaths and links.",
      inputSchema: {
        player: z.string().min(1).max(40),
        boss: z.string().max(60).optional().describe("only this boss's (e.g. Nex, Vorkath, The Leviathan)"),
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: READ,
    },
    guard(async ({ player, boss, limit }: { player: string; boss?: string; limit?: number }) => {
      const p = await out.page(player);
      const { fights } = await out.fights(p.channel);
      const key = boss ? bossKey(boss) : null;
      const list = fights.filter((f) => !(f as { glimpse?: string }).glimpse && (!key || bossKey(fightBoss(f)).includes(key)));
      return { player: p.channel, name: p.name, page: pageUrl(p.channel), encounters: list.slice(0, limit ?? 15).map((f) => encounter(p.channel, f)), of: list.length };
    }),
  );

  server.registerTool(
    "personal_bests",
    {
      title: "Personal bests",
      description: "A player's quickest game kill time for each boss (and team size) on record, with how many kills were timed.",
      inputSchema: { player: z.string().min(1).max(40), boss: z.string().max(60).optional() },
      annotations: READ,
    },
    guard(async ({ player, boss }: { player: string; boss?: string }) => {
      const p = await out.page(player);
      const { history } = await out.fights(p.channel);
      const key = boss ? bossKey(boss) : null;
      return bests(history.filter((e) => !key || e.key.includes(key))).map((b) => ({
        boss: b.boss,
        team: b.team,
        best: b.best.time,
        when: day(b.best.at),
        kills_timed: b.kills,
        last_kill: day(b.last),
        recording: b.best.id ? { id: b.best.id, study: debriefUrl(p.channel, b.best.id) } : "no longer up",
      }));
    }),
  );

  server.registerTool(
    "kill_history",
    {
      title: "Kill history",
      description: "Every game kill time on record for one boss on a player's page, oldest first: the trend, and which are still up to study.",
      inputSchema: { player: z.string().min(1).max(40), boss: z.string().min(1).max(60) },
      annotations: READ,
    },
    guard(async ({ player, boss }: { player: string; boss: string }) => {
      const p = await out.page(player);
      const { history } = await out.fights(p.channel);
      const key = bossKey(boss);
      const rows = history.filter((e) => e.key.includes(key));
      let quickest = Infinity;
      return rows.map((e) => {
        const s = seconds(e.time);
        const best = s < quickest;
        if (best) quickest = s;
        return { when: day(e.at), boss: e.boss, time: e.time, team: e.team ?? null, quickest_so_far: best, id: e.id ?? null };
      });
    }),
  );

  server.registerTool(
    "boss_activity",
    {
      title: "Boss activity across Outside",
      description: "Which bosses are being fought across every open page: the busiest over the last day and week, every boss with an encounter still up, and with a boss, its encounters.",
      inputSchema: { boss: z.string().max(60).optional() },
      annotations: READ,
    },
    guard(async ({ boss }: { boss?: string }) => {
      const a = await out.arrayFights(boss);
      if (boss) return { boss, encounters: a.fights.slice(0, 30).map((f) => ({ player: f.channel, ...encounter(f.channel, f) })) };
      return { busiest: a.bosses ?? [], every: (a.every ?? []).map((e) => ({ boss: e.boss, up: e.n, last: day(e.last) })) };
    }),
  );

  server.registerTool(
    "hiscores",
    {
      title: "Hiscores",
      description:
        "Outside's hiscores across every open page: without a boss, every boss with its encounters, kills and players; with one, each page's fastest game kill time, ranked within each team size, with the encounter it was in.",
      inputSchema: {
        boss: z.string().max(60).optional(),
        team: z.string().max(20).optional().describe('a team size as the game says it ("Solo", "3 players")'),
        limit: z.number().int().min(1).max(100).optional(),
      },
      annotations: READ,
    },
    guard(async ({ boss, team, limit }: { boss?: string; team?: string; limit?: number }) => {
      const h = await out.hiscores(boss, team, limit);
      if (!boss) return (h.bosses ?? []).map((b) => ({ boss: b.boss, encounters: b.fights, kills: b.kills, players: b.players, last: day(b.last) }));
      return (h.rows ?? []).map((r) => ({
        rank: r.rank,
        player: r.channel,
        name: r.name,
        team: r.team || null,
        time: r.time,
        when: day(r.at),
        kills_timed: r.kills,
        study: debriefUrl(r.channel, r.fight),
      }));
    }),
  );

  server.registerTool(
    "recent_events",
    {
      title: "Recent events",
      description: "The newest kills, levels, pets, drops and collection log slots across open pages (outside.wiki's field reports).",
      inputSchema: { player: z.string().max(40).optional(), kind: z.string().max(20).optional().describe("kill, level, pet, drop, slot, clue…"), limit: z.number().int().min(1).max(100).optional() },
      annotations: READ,
    },
    guard(async ({ player, kind, limit }: { player?: string; kind?: string; limit?: number }) => {
      const ch = player ? (await out.page(player)).channel : null;
      const { events } = await out.events();
      return events
        .filter((e) => (!ch || e.channel === ch) && (!kind || e.kind === kind))
        .slice(-(limit ?? 20))
        .reverse()
        .map(({ id: _id, at, ...rest }) => ({ when: day(at), ...rest }));
    }),
  );

  server.registerTool(
    "coach_encounter",
    {
      title: "Coach one encounter",
      description:
        "Read one recording tick by tick (Debrief's reader, on this computer) and say where the time and hitpoints went: lost ticks and their longest stretches, swaps that cost an attack, hits taken with no protection prayer, each phase's length, and the moment worth practising.",
      inputSchema: { player: z.string().min(1).max(40), id: z.string().regex(/^[A-Za-z0-9_-]{22}$/).describe("the encounter's id, from list_encounters") },
      annotations: READ,
    },
    guard(async ({ player, id }: { player: string; id: string }) => {
      const p = await out.page(player);
      const s = await out.study(p.channel, id);
      const c = coach(s);
      return {
        boss: c.name,
        length: clock(c.length),
        kill: c.kill,
        died: c.died,
        attacks: { total: c.attacks, specials: c.specials, by_name: c.attackCounts },
        lost_ticks: {
          total: c.lostTicks,
          seconds: Math.round(c.lostTicks * 0.6 * 10) / 10,
          no_target: c.noTargetTicks,
          longest: c.lostStretches.map((x) => ({ at: clock(x.from), tick: x.from, ticks: x.ticks, phase: x.phase, weapon: weaponName(s.fight, x.from) })),
          after_weapon_swaps: { swaps: c.weaponSwaps, lost: c.lostAfterSwaps },
        },
        damage_taken: {
          hits: c.hitsTaken,
          total: c.damageTaken,
          unprotected: c.damageTakenUnprotected,
          biggest: c.biggestHits.map((h) => ({ at: clock(h.t), tick: h.t, amount: h.amount, prayer: h.prayer ?? "no protection prayer" })),
          ticks_without_protection: c.protectionOffTicks,
        },
        phases: c.phases.map((x) => ({ phase: x.name, length: clock(x.ticks), ticks: x.ticks })),
        practise: c.practise ? { ...c.practise, at: clock(c.practise.t), link: replayUrl(p.channel, id, c.practise.t) } : null,
        study: debriefUrl(p.channel, id),
        how_its_counted:
          "a lost tick: a weapon ready, a target alive in sight, no attack begun (Blert's idea; the recorder's off-by-one timing is forgiven). Protection: a protect prayer up on the tick a hit landed or the one before.",
      };
    }),
  );

  server.registerTool(
    "compare_encounters",
    {
      title: "Compare two kills",
      description:
        "Line one kill up against another of the same boss (by default the page's quickest of that boss still up) wherever both reached the same point (each phase, a raid's rooms, the kill), and say stretch by stretch where the time went.",
      inputSchema: {
        player: z.string().min(1).max(40),
        id: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
        against: z.string().regex(/^[A-Za-z0-9_-]{22}$/).optional().describe("another encounter's id; default: the page's quickest of the boss"),
        against_player: z.string().max(40).optional().describe("whose page `against` is on, when it's another player's"),
      },
      annotations: READ,
    },
    guard(async ({ player, id, against, against_player }: { player: string; id: string; against?: string; against_player?: string }) => {
      const p = await out.page(player);
      let other = against;
      let otherCh = against_player ? (await out.page(against_player)).channel : p.channel;
      if (!other) {
        const { fights } = await out.fights(p.channel);
        const me = fights.find((f) => f.id === id);
        if (!me) throw new OutsideError("no encounter with that id on " + p.channel + "'s page", 404);
        const key = bossKey(fightBoss(me));
        const timed = fights
          .filter((f) => f.id !== id && bossKey(fightBoss(f)) === key && !f.died)
          .map((f) => ({ f, s: seconds(f.times?.[0]?.time ?? "") }))
          .filter((x) => Number.isFinite(x.s))
          .sort((a, b) => a.s - b.s);
        if (!timed.length) throw new OutsideError("no other timed kill of " + fightBoss(me) + " is up on this page to compare with", 404);
        other = timed[0].f.id;
        otherCh = p.channel;
      }
      const [a, b] = await Promise.all([out.study(p.channel, id), out.study(otherCh, other)]);
      const cmp = compareKills(a, b);
      const worst = cmp.stretches.reduce((m, x) => (x.diff > (m?.diff ?? -Infinity) ? x : m), null as null | (typeof cmp.stretches)[number]);
      return {
        this: { id, length: clock(a.length), kill_time: a.kill?.time ?? null },
        against: { player: otherCh, id: other, length: clock(b.length), kill_time: b.kill?.time ?? null },
        lined_up_by: cmp.by,
        stretches: cmp.stretches.map((x) => ({ stretch: x.name, this: clock(x.a), against: clock(x.b), slower_by: Math.round(x.diff * 0.6 * 10) / 10 + " s" })),
        most_time_lost: worst && worst.diff > 0 ? { stretch: worst.name, seconds: Math.round(worst.diff * 0.6 * 10) / 10 } : null,
        lost_ticks: { this: a.lost.lost, against: b.lost.lost },
        study: debriefUrl(p.channel, id, undefined, { channel: otherCh, id: other }),
      };
    }),
  );

  server.registerTool(
    "practice_link",
    {
      title: "Practise a moment",
      description:
        "A link to an encounter on outside.wiki's replay at the moment worth practising (by default the coach's pick: just before a death, else the longest stretch of lost ticks), where \"play from here\" hands the fight to the OpenScim fight simulator from that tick. Also the same moment in Debrief.",
      inputSchema: { player: z.string().min(1).max(40), id: z.string().regex(/^[A-Za-z0-9_-]{22}$/), tick: z.number().int().min(0).optional() },
      annotations: READ,
    },
    guard(async ({ player, id, tick }: { player: string; id: string; tick?: number }) => {
      const p = await out.page(player);
      let t = tick;
      let why = "the tick asked for";
      if (t == null) {
        const c = coach(await out.study(p.channel, id));
        t = c.practise?.t ?? 0;
        why = c.practise?.why ?? "the start: nothing stood out";
      }
      return {
        at: clock(t),
        tick: t,
        why,
        replay: replayUrl(p.channel, id, t),
        study: debriefUrl(p.channel, id, t),
        note: "the replay's \"play from here\" opens OpenScim (openscim.dev) in a new tab and hands it the recording up to this tick; it shows for bosses OpenScim can take over.",
      };
    }),
  );

  server.registerTool(
    "recap_encounter",
    {
      title: "Recap an encounter",
      description:
        "A two or three sentence recap of one encounter, written by a small model on Cloudflare's free Workers AI from the coach's numbers and the relay's own record (kill time, kill count, earlier kills). Kept by the relay: the same fight's recap is written once.",
      inputSchema: { player: z.string().min(1).max(40), id: z.string().regex(/^[A-Za-z0-9_-]{22}$/) },
      annotations: { readOnlyHint: false, openWorldHint: true, idempotentHint: true },
    },
    guard(async ({ player, id }: { player: string; id: string }) => {
      const p = await out.page(player);
      const r = await out.recap(p.channel, id, recapFacts(coach(await out.study(p.channel, id))));
      return { recap: r.recap, written_by: r.model, kept: r.cached, from: r.facts };
    }),
  );

  return server;
}
