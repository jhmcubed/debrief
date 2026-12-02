/**
 * Kill times and splits from a recording's own chat lines: the game's times, not the recording's length. A TypeScript
 * port of outside.wiki's times.js (ghillie's tools/release-kit/prototypes/outside-splash/replay/times.js, 11/22/2026),
 * whose kill lines are read as RuneLite's ChatCommandsPlugin reads them (KILLCOUNT_PATTERN, KILL_DURATION_PATTERN,
 * NEW_PB_PATTERN, RAIDS_PB_PATTERN, RAIDS_DURATION_PATTERN), with the game's <col> tags optional because the recorder
 * takes them out. Splits (a raid's rooms, a run's waves) are read from the game's own lines the same way.
 */

export interface Kill {
  boss: string | null;
  time: string;
  sec: number;
  pb: string | null;
  /** the line said new personal best, or the time equals the PB it names */
  best: boolean;
  t: number;
  team: string | null;
}

export interface Split {
  name: string;
  from: number;
  to: number;
  time: string | null;
  sec: number | null;
  pb: string | null;
  best: boolean;
}

export interface Times {
  kills: Kill[];
  splits: Split[];
}

const TEAM = "(\\d+(?:\\+|-\\d+)? players?|Solo)";
const PREFIX =
  "(?:(?:Fight |Lap |Challenge |Corrupted challenge )?duration:|Subdued in|(?<!total )completion time:|The Fractured Archive: Total completion time:)";
const KILLCOUNT = /Your (completion count for |subdued |completed )?(.+?) ((?:(?:kill|harvest|lap|completion|success|Total Ticket) )?(?:count )?)is: ?([0-9,]+)/;
const KILL_DURATION = new RegExp(PREFIX + " ([0-9:.]+)\\. Personal best: ([0-9:]+(?:\\.[0-9]+)?)", "i");
const NEW_PB = new RegExp(PREFIX + " ([0-9:]+(?:\\.[0-9]+)?) \\(new personal best\\)", "i");
const RAIDS_PB = new RegExp(
  "Congratulations - your raid is complete!\\s*Team size: " + TEAM + " Duration: ([0-9:]+(?:\\.[0-9]+)?) \\(new personal best\\)",
);
const RAIDS_DURATION = new RegExp(
  "Congratulations - your raid is complete!\\s*Team size: " + TEAM + " Duration: ([0-9:.]+) Personal best: ([0-9:]+(?:\\.[0-9]+)?)",
);
const RENAMES: Record<string, string> = { "Barrows chest": "Barrows Chests" };
// (the message types RuneLite's onChatMessage reads; a line with no type is read too)
const TYPES = new Set(["GAMEMESSAGE", "SPAM", "TRADE", "FRIENDSCHATNOTIFICATION"]);

const T = "([0-9]+(?::[0-9]{2})+(?:\\.[0-9]+)?)";
const PB_TAIL = "(?:.*?(?:Personal best: " + T + "|(\\(new personal best\\))))?";
const STARTED = /^Challenge started: (.+?)\.?$/;
const CHALLENGE = new RegExp("^Challenge complete: (.+?)\\. Duration: " + T + "\\.?" + PB_TAIL);
const WAVE_DONE = new RegExp("^(?:Wave )?'?(.+?)'?(?: \\((?:Entry|Story|Normal|Hard) Mode\\))? complete!\\s*Duration: " + T + PB_TAIL, "i");
const FLOOR = new RegExp("^Floor (\\d) time: " + T + PB_TAIL);
const WAVE_START = /^Wave: (\d+)\b/;
const WAVE_TIMED = new RegExp("^Wave:? (\\d+)\\b.*?duration: " + T + PB_TAIL, "i");

/** A chat line as the recorder kept it, with the game's tags and colour words taken out. */
export const clean = (s: unknown): string =>
  String(s == null ? "" : s)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/@[a-z_]+@/gi, "")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** RuneLite's timeStringToSeconds: "1:02:03.4" → 3723.4. */
export function seconds(s: string): number {
  const p = String(s).split(":");
  if (p.length === 2) return parseInt(p[0], 10) * 60 + parseFloat(p[1]);
  if (p.length === 3) return parseInt(p[0], 10) * 3600 + parseInt(p[1], 10) * 60 + parseFloat(p[2]);
  return parseFloat(s);
}

// (a time as the game wrote it, its trailing full stop gone: "2:23.40." is "2:23.40")
const tidy = (s: string) => String(s).replace(/\.+$/, "");

export function fromChats(chats: { t: number; type?: string; text: string }[], ticks: number): Times {
  const kills: (Kill & { isNew?: boolean })[] = [];
  type Open = Omit<Split, "to"> & { to: number | null; wave?: boolean };
  const splits: Open[] = [];
  const open = new Map<string, number>();
  let kc: { boss: string; t: number } | null = null;
  const lines: { t: number; text: string }[] = [];
  for (const m of chats || []) {
    if (!m || typeof m.text !== "string") continue;
    if (m.type && !TYPES.has(m.type)) continue;
    lines.push({ t: m.t | 0, text: clean(m.text) });
  }

  const chapter = (name: string, t: number, d: string, pb: string | undefined, isNew: boolean) => {
    const time = tidy(d);
    const sec = seconds(time);
    let from: number | null = open.has(name) ? open.get(name)! : null;
    open.delete(name);
    // (no start line: as long before its end as the game's own duration)
    if (from == null || from > t) from = Math.max(0, t - Math.round(sec / 0.6));
    splits.push({ name, from, to: t, time, sec, pb: isNew ? time : pb || null, best: isNew || (pb != null && Math.abs(seconds(pb) - sec) < 0.005) });
  };

  for (const { t, text } of lines) {
    let m = KILLCOUNT.exec(text);
    if (m && (m[1] || m[3])) {
      const boss = RENAMES[m[2]] || m[2];
      kc = { boss, t };
      // (a time line that came first, this tick: RuneLite's "out-of-order personal best")
      for (const k of kills) if (!k.boss && Math.abs(k.t - t) <= 1) k.boss = boss;
      continue;
    }
    // splits first (a room's own "Duration: d (new personal best)" would pass for a kill's)
    if ((m = STARTED.exec(text))) {
      open.set(m[1], t);
      continue;
    }
    if ((m = CHALLENGE.exec(text)) || (m = WAVE_DONE.exec(text))) {
      chapter(m[1], t, m[2], m[3], !!m[4]);
      continue;
    }
    if ((m = FLOOR.exec(text))) {
      chapter("floor " + m[1], t, m[2], m[3], !!m[4]);
      continue;
    }
    if ((m = WAVE_TIMED.exec(text))) {
      const name = "wave " + m[1];
      const w = splits.find((c) => c.wave && c.name === name && c.to == null);
      if (w) {
        open.set(w.name, w.from);
        splits.splice(splits.indexOf(w), 1);
      }
      chapter(name, t, m[2], m[3], !!m[4]);
      continue;
    }
    if ((m = WAVE_START.exec(text))) {
      const last = splits[splits.length - 1];
      if (last && last.wave && last.to == null) last.to = t;
      splits.push({ name: "wave " + m[1], from: t, to: null, time: null, sec: null, pb: null, best: false, wave: true });
      continue;
    }
    let time: string | null = null;
    let pb: string | null = null;
    let isNew = false;
    let team: string | null = null;
    if ((m = RAIDS_PB.exec(text))) ((team = m[1]), (time = m[2]), (isNew = true));
    else if ((m = RAIDS_DURATION.exec(text))) ((team = m[1]), (time = m[2]), (pb = m[3]));
    else if ((m = NEW_PB.exec(text))) ((time = m[1]), (isNew = true));
    else if ((m = KILL_DURATION.exec(text))) ((time = m[1]), (pb = m[2]));
    if (time) {
      time = tidy(time);
      const sec = seconds(time);
      let boss: string | null = /^The Fractured Archive:/.test(text) ? "Fractured Archive" : null;
      if (!boss && kc && Math.abs(kc.t - t) <= 1) boss = kc.boss;
      kills.push({
        boss,
        time,
        sec,
        pb: isNew ? time : pb,
        best: isNew || (pb != null && Math.abs(seconds(pb) - sec) < 0.005),
        t,
        team,
      });
    }
  }
  // (a wave runs to the next one's start, else the recording's end)
  for (const c of splits) if (c.to == null) c.to = ticks || c.from;
  splits.sort((a, b) => a.from - b.from);
  return {
    kills: kills.map(({ isNew: _isNew, ...k }) => k),
    splits: splits.map(({ wave: _wave, ...c }) => ({ ...c, to: c.to as number })),
  };
}

/** The encounter's own time: its last kill, or null. */
export const mainKill = (times: Times): Kill | null => (times.kills.length ? times.kills[times.kills.length - 1] : null);

/** Ticks as the game shows a time: 98 → "0:58.80". */
export function clock(ticks: number): string {
  const s = ticks * 0.6;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = (s % 60).toFixed(2).padStart(5, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
