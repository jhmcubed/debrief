import { study, type Study } from "../src/analysis/study";
import { seconds } from "../src/analysis/times";
import { parseStream } from "../src/recording/parse";
import { OUTSIDE, RELAY, recordingUrl, replayUrl, type Channel, type FightMeta, type TimeEntry } from "../src/relay";

/**
 * Outside's public data, as the MCP server reads it: the same relay answers outside.wiki and Debrief read
 * (jhmcubed/outstation, docs/protocol.md), nothing anyone couldn't open in a browser. Recordings are read here, on the
 * player's own computer, by Debrief's own reader, so studying a fight costs the relay one request.
 *
 * Every relay request is a request on Cloudflare's Free plan (Outside's budget is shared by everyone), so lists are kept
 * for a minute and studies for the session.
 */

export type Fetcher = typeof fetch;

export interface Page extends Channel {
  live?: boolean;
  game?: boolean;
}

export interface Fights {
  channel: string;
  name: string;
  fights: FightMeta[];
  history: TimeEntry[];
}

export const debriefUrl = (channel: string, id: string, t?: number, vs?: { channel: string; id: string }) =>
  `https://debrief.outside.wiki/?f=${encodeURIComponent(channel)}/${encodeURIComponent(id)}` +
  (t != null ? `&t=${Math.floor(t)}` : "") +
  (vs ? `&vs=${encodeURIComponent(vs.channel)}/${encodeURIComponent(vs.id)}` : "");

export const pageUrl = (channel: string) => `${OUTSIDE}/${encodeURIComponent(channel)}`;

/** A boss's name as outside.wiki matches it (the relay's bossKey). */
export const bossKey = (name: string) =>
  String(name || "").toLowerCase().replace(/^(the|subdued) /, "").replace(/[^a-z0-9]+/g, " ").replace(/ mode$/, "").trim();

/** What a fight is called: the game's kill line's boss, else the recording's label, else its foe. */
export const fightBoss = (f: FightMeta) => f.times?.find((k) => k.boss)?.boss || f.label || f.foe || "an encounter";

const LIST_MS = 60_000;

export class Outside {
  private lists = new Map<string, { at: number; value: Promise<unknown> }>();
  private studies = new Map<string, Promise<Study>>();

  constructor(
    private readonly fetcher: Fetcher = fetch,
    readonly relay = RELAY,
    private readonly now = () => Date.now(),
  ) {}

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const r = await this.fetcher(this.relay + path, { ...init, headers: { accept: "application/json", ...(init?.headers || {}) } });
    const text = await r.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      /* (not JSON: said below) */
    }
    if (!r.ok) {
      const why = body && typeof body === "object" && "error" in body ? String((body as { error: unknown }).error) : `${r.status}`;
      throw new OutsideError(`${path}: ${why}`, r.status);
    }
    return body as T;
  }

  /** a read kept for a minute (the same answer for every tool that asks in that time) */
  private held<T>(key: string, read: () => Promise<T>): Promise<T> {
    const h = this.lists.get(key);
    if (h && this.now() - h.at < LIST_MS) return h.value as Promise<T>;
    const value = read();
    this.lists.set(key, { at: this.now(), value });
    value.catch(() => this.lists.delete(key));
    return value;
  }

  pages(): Promise<Page[]> {
    return this.held("pages", async () => {
      const j = await this.json<{ channels?: Page[] }>("/channels");
      return (j.channels || []).filter((c) => c && typeof c.channel === "string");
    });
  }

  /** A page by its address or its name, as a person would type either ("Sburb", "frog n toad", "frog_ntoad"). */
  async page(who: string): Promise<Page> {
    const want = who.trim().toLowerCase();
    const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const pages = await this.pages();
    const hit =
      pages.find((p) => p.channel === want) ||
      pages.find((p) => (p.name || "").toLowerCase() === want) ||
      pages.find((p) => flat(p.channel) === flat(want) || flat(p.name || "") === flat(want));
    if (!hit) throw new OutsideError(`no page on outside.wiki called "${who}"`, 404);
    return hit;
  }

  fights(channel: string, withId?: string): Promise<Fights> {
    return this.held("fights:" + channel + ":" + (withId || ""), async () => {
      const j = await this.json<{ fights?: FightMeta[]; history?: TimeEntry[] }>(
        "/fights/" + encodeURIComponent(channel) + (withId ? "?with=" + encodeURIComponent(withId) : ""),
      );
      const page = (await this.pages()).find((p) => p.channel === channel);
      return { channel, name: page?.name || channel, fights: j.fights || [], history: j.history || [] };
    });
  }

  arrayFights(boss?: string) {
    return this.held("array:" + (boss || ""), () =>
      this.json<ArrayFights>("/array/fights" + (boss ? "?boss=" + encodeURIComponent(bossKey(boss)) : "")),
    );
  }

  /** The hiscores (the relay's D1 copy, 12/05/2026): every boss's counts, or one boss's fastest page by page. */
  hiscores(boss?: string, team?: string, limit?: number) {
    const q = new URLSearchParams();
    if (team) q.set("team", team);
    if (limit) q.set("limit", String(limit));
    const path = boss ? "/hiscores/" + encodeURIComponent(bossKey(boss)) + (q.size ? "?" + q : "") : "/hiscores";
    return this.held("hiscores:" + path, () => this.json<Hiscores>(path));
  }

  events() {
    return this.held("events", () => this.json<{ events: ArrayEvent[] }>("/array/events"));
  }

  /** One fight's recording, read and studied by Debrief's own code: once a session. */
  study(channel: string, id: string): Promise<Study> {
    const key = channel + "/" + id;
    let s = this.studies.get(key);
    if (!s) {
      s = (async () => {
        const url = recordingUrl(channel, id).replace(RELAY, this.relay);
        const r = await this.fetcher(url);
        if (!r.ok || !r.body) throw new OutsideError(`that recording isn't open to everyone (${r.status})`, r.status);
        return study(await parseStream(r.body));
      })();
      this.studies.set(key, s);
      s.catch(() => this.studies.delete(key));
    }
    return s;
  }

  recap(channel: string, id: string, facts: unknown) {
    return this.json<{ recap: string; cached: boolean; model: string; facts: unknown }>(
      "/recap/" + encodeURIComponent(channel) + "/" + encodeURIComponent(id),
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ facts }) },
    );
  }
}

export class OutsideError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface ArrayFights {
  fights: (FightMeta & { channel: string; name: string })[];
  bosses?: { boss: string; key: string; day: number; week: number }[];
  every?: { boss: string; key: string; n: number; last: number }[];
}

export interface Hiscores {
  bosses?: { boss: string; key: string; fights: number; kills: number; players: number; last: number }[];
  boss?: string;
  rows?: { rank: number; channel: string; name: string; team: string; seconds: number; time: string; fight: string; at: number; kills: number }[];
}

export interface ArrayEvent {
  id: number;
  at: number;
  channel: string;
  kind: string;
  boss?: string;
  kc?: number;
  skill?: string;
  level?: number;
  item?: string;
  [k: string]: unknown;
}

/** The page's personal bests: each boss's (and team size's) quickest game time in its history, with how many. */
export function bests(history: TimeEntry[]) {
  const by = new Map<string, { boss: string; team: string | null; best: TimeEntry; kills: number; last: number }>();
  for (const e of history) {
    const s = seconds(e.time);
    if (!Number.isFinite(s)) continue;
    const k = e.key + "|" + (e.team || "");
    const g = by.get(k);
    if (!g) by.set(k, { boss: e.boss, team: e.team || null, best: e, kills: 1, last: e.at });
    else {
      g.kills++;
      g.last = Math.max(g.last, e.at);
      if (s < seconds(g.best.time)) g.best = e;
    }
  }
  return [...by.values()].sort((a, b) => b.kills - a.kills);
}

export { replayUrl, seconds };
