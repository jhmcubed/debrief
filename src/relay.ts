/**
 * The relay that serves outside.wiki's pages (jhmcubed/outstation, relay/): its answers about public fights are
 * readable from any site. Debrief reads three of them: the pages (/channels), a page's fights (/fights/<channel>) and a
 * fight's recording (/fights/<channel>/<id>.jsonl.gz).
 */
export const RELAY = "https://relay.ghillie.workers.dev";
export const OUTSIDE = "https://outside.wiki";

export interface Channel {
  channel: string;
  name: string;
}

export interface FightTime {
  boss: string | null;
  time: string;
  t: number;
  pb?: string;
  best?: boolean;
  team?: string;
}

export interface FightMeta {
  id: string;
  foe: string;
  label: string;
  /** when it began, ms */
  at: number;
  ticks: number;
  died: boolean;
  taken: number;
  dealt: number;
  size: number;
  public: boolean;
  times?: FightTime[] | null;
  kept?: boolean;
  best?: boolean;
  featured?: boolean;
}

export interface TimeEntry {
  key: string;
  boss: string;
  at: number;
  t: number;
  time: string;
  pb?: string;
  best?: boolean;
  team?: string;
  id?: string;
}

async function getJson<T>(path: string, fetcher: typeof fetch): Promise<T> {
  const r = await fetcher(RELAY + path, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return (await r.json()) as T;
}

export async function fetchChannels(fetcher: typeof fetch = fetch): Promise<Channel[]> {
  const j = await getJson<{ channels?: Channel[] }>("/channels", fetcher);
  return Array.isArray(j.channels) ? j.channels.filter((c) => c && typeof c.channel === "string") : [];
}

export async function fetchFights(channel: string, fetcher: typeof fetch = fetch): Promise<{ fights: FightMeta[]; history: TimeEntry[] }> {
  const j = await getJson<{ fights?: FightMeta[]; history?: TimeEntry[] }>("/fights/" + encodeURIComponent(channel), fetcher);
  return { fights: Array.isArray(j.fights) ? j.fights : [], history: Array.isArray(j.history) ? j.history : [] };
}

/** A page's fights and kill times, with what it's called. */
export interface PageData {
  channel: string;
  name: string;
  fights: FightMeta[];
  history: TimeEntry[];
}

/**
 * Every page's fights and times: lists only, never recordings. A page that doesn't answer is left out and counted.
 */
export async function fetchAllPages(fetcher: typeof fetch = fetch, onProgress?: (done: number, of: number) => void): Promise<{ pages: PageData[]; missed: number }> {
  const channels = await fetchChannels(fetcher);
  let done = 0,
    missed = 0;
  const pages = await Promise.all(
    channels.map(async (c) => {
      try {
        const d = await fetchFights(c.channel, fetcher);
        return { channel: c.channel, name: c.name || c.channel, ...d };
      } catch {
        missed++;
        return null;
      } finally {
        onProgress?.(++done, channels.length);
      }
    }),
  );
  return { pages: pages.filter((p): p is PageData => !!p), missed };
}

export const recordingUrl = (channel: string, id: string) =>
  `${RELAY}/fights/${encodeURIComponent(channel)}/${encodeURIComponent(id)}.jsonl.gz`;

/** The fight on outside.wiki, at a tick: its 3D replay. */
export const replayUrl = (channel: string, id: string, t?: number) =>
  `${OUTSIDE}/${encodeURIComponent(channel)}/fight/${encodeURIComponent(id)}${t != null ? `?t=${Math.floor(t)}` : ""}`;

/** The same, as a frame for another page: outside.wiki's replay with only its view and a slim bar, opened at a tick. */
export const embedUrl = (channel: string, id: string, t = 0) =>
  `${OUTSIDE}/${encodeURIComponent(channel)}/fight/${encodeURIComponent(id)}?embed=1&t=${Math.max(0, Math.floor(t))}`;
