import { useEffect, useState } from "react";
import { fetchFights, type FightMeta } from "./relay";

/**
 * A trip (the plugin's update 8): a boss's instance's kills in a row, each its own recording. outside.wiki plays one
 * whole and puts it on one card; here it's read side by side (views/Trip.tsx), and a kill of one says so (Study's strip).
 */

/** How long a stay can be and still be a short visit (outside.wiki's replay/visits.js, the relay's VISIT_TICKS). */
export const VISIT_TICKS = 100;

/** A short visit, survived: a run of them (the Corporeal Beast's teleport in and out) is counted in visits, not kills. */
export const shortVisit = (f: FightMeta) => !f.died && f.ticks > 0 && f.ticks <= VISIT_TICKS;

/** A trip that's a run of visits (outside.wiki's isVisits). */
export const isVisits = (f: FightMeta) => !!f.trip && (f.trip.visits === true || /^(v:|visit)/.test(String(f.trip.id || "")));

/** How soon after a visit's end the next must begin to be of its run (the relay's VISIT_GAP_MS). */
export const VISIT_GAP_MS = 10 * 60_000;

/**
 * Runs of short visits sent before the plugin gave them a trip of their own, each given one as outside.wiki's profile
 * does (replay/visits.js's mark, the relay's fightGroups): {id: "v:" + its first recording's id, no, visits}. A copy of
 * the list; the rest as they were.
 */
export function markVisits(fights: FightMeta[]): FightMeta[] {
  const byTime = fights.filter((f) => !f.trip?.id).sort((a, b) => a.at - b.at);
  const trips = new Map<string, FightMeta["trip"]>();
  let run: FightMeta[] = [];
  const close = () => {
    if (run.length > 1) run.forEach((x, i) => trips.set(x.id, { id: "v:" + run[0].id, no: i + 1, visits: true }));
    run = [];
  };
  for (const f of byTime) {
    const last = run[run.length - 1];
    const joins = !!last && last.foe === f.foe && f.at >= last.at && f.at - (last.at + last.ticks * 600) <= VISIT_GAP_MS;
    if (!joins) close();
    if (!joins && !shortVisit(f)) continue;
    run.push(f);
    if (!shortVisit(f)) close();
  }
  close();
  return fights.map((f) => (trips.has(f.id) ? { ...f, trip: trips.get(f.id) } : f));
}

/** The fight's trip in the list, in order, or null when it's alone (no trip, or none of the rest still up). */
export function tripOf(list: FightMeta[], id: string): FightMeta[] | null {
  const fights = markVisits(list);
  const f = fights.find((x) => x.id === id);
  if (!f?.trip?.id) return null;
  const all = fights.filter((x) => x.trip?.id === f.trip!.id).sort((a, b) => a.trip!.no - b.trip!.no);
  return all.length > 1 ? all : null;
}

/** What each recording of a trip was: "kill", "visit", or how the trip ended on the last ("died", "left"...). */
export function stepWord(f: FightMeta, visits: boolean): string {
  if (f.died) return "fell";
  if (visits && shortVisit(f)) return "visit";
  return "kill";
}

// (a page's list with the fight in it, read once a fight: the trip view and the strip over a study both want it)
const LISTS = new Map<string, Promise<FightMeta[]>>();

export function pageWith(channel: string, id: string): Promise<FightMeta[]> {
  const key = `${channel}/${id}`;
  let p = LISTS.get(key);
  if (!p) {
    p = fetchFights(channel, fetch, id).then((d) => d.fights);
    p.catch(() => LISTS.delete(key));
    LISTS.set(key, p);
  }
  return p;
}

/** Forget the lists read (the tests' fake relay changes between them). */
export const forgetTrips = () => LISTS.clear();

export type TripState =
  | { state: "reading" }
  | { state: "alone"; fight: FightMeta | null }
  | { state: "ready"; trip: FightMeta[]; at: number; visits: boolean }
  | { state: "error"; message: string };

/** The fight's trip from the relay: its recordings in order and where this one is among them. */
export function useTrip(channel: string, id: string): TripState {
  const [s, set] = useState<{ key: string; v: TripState }>({ key: "", v: { state: "reading" } });
  const key = `${channel}/${id}`;
  useEffect(() => {
    let live = true;
    pageWith(channel, id)
      .then((fights) => {
        if (!live) return;
        const trip = tripOf(fights, id);
        set({
          key,
          v: trip ? { state: "ready", trip, at: trip.findIndex((x) => x.id === id), visits: trip.some(isVisits) } : { state: "alone", fight: fights.find((x) => x.id === id) ?? null },
        });
      })
      .catch((e) => live && set({ key, v: { state: "error", message: String(e?.message || e) } }));
    return () => {
      live = false;
    };
  }, [key]);
  return s.key === key ? s.v : { state: "reading" };
}
