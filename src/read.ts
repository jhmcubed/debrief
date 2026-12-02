import { study, type Study } from "./analysis/study";
import { bundledUrl, demoOf } from "./demos";
import { LoadError, loadFight } from "./recording/load";
import { recordingUrl } from "./relay";
import type { FightRef } from "./url";

/** A fight read and studied, and where from. */
export interface Read {
  key: string;
  study: Study;
  /** how long the fetch and the parse took */
  ms: number;
  source: string;
  /** the relay has it for everyone (else it's the site's own copy, and outside.wiki can't show it) */
  relayHasIt: boolean;
}

export const refKey = (r: FightRef | null) => (r ? `${r.channel}/${r.id}` : "");

// The last few fights read, so going between a study and a compare (or swapping A and B) doesn't fetch them again.
const CACHE = new Map<string, Read>();
const KEEP = 4;

export const cached = (key: string): Read | null => CACHE.get(key) ?? null;

function remember(r: Read) {
  CACHE.delete(r.key);
  CACHE.set(r.key, r);
  while (CACHE.size > KEEP) CACHE.delete(CACHE.keys().next().value!);
}

/**
 * A fight, fetched and read in the worker, then studied. A demo the relay doesn't have for everyone comes from the
 * site's own copy. `keep` holds it among the last few read (a view of many kills reads past them instead).
 */
export async function readFight(
  ref: FightRef,
  o: { onProgress?(p: { read: number; total: number | null }): void; signal?: AbortSignal; keep?: boolean } = {},
): Promise<Read> {
  const key = refKey(ref);
  const had = CACHE.get(key);
  if (had) return had;
  const read = async (url: string, source: string, relayHasIt: boolean) => {
    const { fight, ms } = await loadFight(url, o.onProgress, o.signal);
    const r: Read = { key, study: study(fight), ms, source, relayHasIt };
    if (o.keep !== false) remember(r);
    return r;
  };
  try {
    return await read(recordingUrl(ref.channel, ref.id), "the relay", true);
  } catch (e) {
    const demo = demoOf(ref.channel, ref.id);
    if (o.signal?.aborted || !demo?.bundled || !(e instanceof LoadError)) throw e;
    return read(bundledUrl(demo), "this site's copy", false);
  }
}
