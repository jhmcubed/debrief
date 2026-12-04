import { useEffect, useMemo, useState } from "react";
import { across, bossKey, type TrendPoint } from "../analysis/many";
import { clock, seconds } from "../analysis/times";
import type { FightMeta } from "../relay";
import { stepWord, useTrip } from "../trip";
import type { FightRef } from "../url";
import { AcrossResult, readKills, type Reading } from "./Boss";
import { TrendChart } from "./bossCharts";

/**
 * A trip whole (12/04/2026; Jace: "if i click the study the fight button in the replay viewer for a replay that is a
 * trip, do you think debrief should open all of the kills as a trip?"): its kills one by one, their times across the
 * trip, and every one of its recordings read together, where the player stood and what the boss did in each stretch.
 * A kill is studied on its own from here, at the tick the address carries for the one it was opened at.
 */
export interface TripProps {
  channel: string;
  /** the recording it was opened at */
  id: string;
  /** that recording's tick, where it was opened from */
  t: number | null;
  open(r: FightRef, t?: number | null): void;
  compare(a: FightRef, b: FightRef): void;
  /** the recording opened at, alone */
  alone(): void;
  onBoss(boss: string): void;
}

const when = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const day = (at: number) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const num = (n: number) => Math.round(n).toLocaleString("en-US");

/** A recording's kill time: the game's own, else its length. */
function timeOf(f: FightMeta): { time: string; sec: number; game: boolean } {
  const t = f.times?.find((x) => x && x.time);
  const sec = t ? seconds(t.time) : NaN;
  return Number.isFinite(sec) ? { time: t!.time, sec, game: true } : { time: clock(f.ticks), sec: f.ticks * 0.6, game: false };
}

// (the recordings read together at once below this many bytes; past it, on a click)
const AT_ONCE = 40 * 1048576;

export function Trip(props: TripProps) {
  const s = useTrip(props.channel, props.id);
  if (s.state === "reading") return <div className="panel loading" role="status">reading the trip…</div>;
  if (s.state === "error") return <p className="panel error">the relay didn't answer ({s.message})</p>;
  if (s.state === "alone")
    return (
      <div className="panel">
        <p className="empty">{s.fight ? "This fight isn't part of a trip (or the rest of it is gone from the page)." : "This fight isn't on its page any more."}</p>
        <button className="chip on primary" onClick={props.alone}>
          study it alone
        </button>
      </div>
    );
  return <TripView {...props} trip={s.trip} at={s.at} visits={s.visits} />;
}

function TripView({ channel, t, open, compare, alone, onBoss, trip, at, visits }: TripProps & { trip: FightMeta[]; at: number; visits: boolean }) {
  const foe = trip[0].foe || trip[0].label || "a boss";
  const words = trip.map((f) => stepWord(f, visits));
  const kills = words.filter((w) => w === "kill").length;
  const visitN = words.filter((w) => w === "visit").length;
  const fell = words.filter((w) => w === "fell").length;
  const end = trip[trip.length - 1].trip?.end;
  const ticks = trip.reduce((n, f) => n + f.ticks, 0);
  const bytes = trip.reduce((n, f) => n + (f.size || 0), 0);
  const [picked, setPicked] = useState<string[]>([]);
  const pick = (x: string) => setPicked((was) => (was.includes(x) ? was.filter((y) => y !== x) : [...was, x].slice(-2)));
  // (the recordings read at once when they're small, as a trip's are: their kill lines give each kill's time where the
  // list has none yet, and the damage is the player's own; the list's dealt is every hitsplat on an NPC, everyone's)
  const [go, setGo] = useState(bytes < AT_ONCE);
  const { reading, byId } = useTogether(channel, trip, foe, go);
  const timed = trip.map((f) => {
    const k = byId.get(f.id)?.kill;
    return k?.time ? { time: k.time, sec: k.sec, game: true } : timeOf(f);
  });
  const own = (f: FightMeta) => byId.get(f.id)?.damage ?? null;

  // (each kill's time across the trip, as the boss view's trend draws a page's: the quickest so far, lower is quicker)
  const points = useMemo<TrendPoint[]>(() => {
    let best = Infinity;
    return trip
      .map((f, i) => ({ f, i }))
      .filter(({ i }) => words[i] === "kill")
      .map(({ f, i }) => {
        const tt = timed[i];
        const record = tt.sec < best;
        best = Math.min(best, tt.sec);
        const pb = f.times?.find((x) => x?.pb)?.pb;
        const pbSec = pb ? seconds(pb) : NaN;
        return { at: f.at, sec: tt.sec, time: tt.time, id: f.id, open: true, best, pb: Number.isFinite(pbSec) ? Math.min(pbSec, tt.sec) : null, record };
      });
  }, [trip, byId]);

  const tally = [
    kills ? `${kills} kill${kills === 1 ? "" : "s"}` : null,
    visitN ? `${visitN} visit${visitN === 1 ? "" : "s"}` : null,
    fell ? `fell ${fell === 1 ? "once" : fell + " times"}` : null,
  ].filter(Boolean);
  return (
    <div className="trip">
      <section className="panel summary" aria-label={`a trip at ${foe}`}>
        <div className="summary-head">
          <h2>
            {foe} <span className="dim">· a trip</span>
          </h2>
          <span className="dim">
            {tally.join(", ")}
            {end && end !== "died" ? `, then ${end}` : ""} · {clock(ticks)} recorded · {day(trip[0].at)}, from {when(trip[0].at)}
          </span>
          <span className="watch">
            <button className="link" onClick={() => onBoss(bossKey(foe))}>
              {foe} across every kill
            </button>
          </span>
        </div>
      </section>

      <section className="panel" aria-label="the trip, one by one">
        <div className="panel-head">
          <h3>one by one</h3>
          <span className="dim">each recording of the trip, in the order fought</span>
          <button className="chip on board-go primary" disabled={picked.length !== 2} onClick={() => {
            // (A is the slower: the one studied, the quicker drawn on its clock, as the boss view's board picks them)
            const [x, y] = [...picked].map((p) => trip.findIndex((f) => f.id === p)).sort((a, b) => timed[b].sec - timed[a].sec);
            compare({ channel, id: trip[x].id }, { channel, id: trip[y].id });
          }}>
            compare the two picked
          </button>
        </div>
        <div className="board-scroll">
          <table className="fights board trip-kills">
            <thead>
              <tr>
                <th scope="col" className="num">
                  #
                </th>
                <th scope="col">when</th>
                <th scope="col" className="num">
                  time
                </th>
                <th scope="col" className="num" title="your own hitsplats on the boss and the rest, as recorded">
                  dealt
                </th>
                <th scope="col" className="num">
                  taken
                </th>
                <th scope="col">what</th>
                <th scope="col">study</th>
                <th scope="col">pick</th>
              </tr>
            </thead>
            <tbody>
              {trip.map((f, i) => (
                <tr key={f.id} className={(i === at ? "here" : "") + (picked.includes(f.id) ? " picked" : "") || undefined} aria-current={i === at ? "true" : undefined}>
                  <td className="num dim">{i + 1}</td>
                  <td className="dim">{when(f.at)}</td>
                  <td className="num">
                    {timed[i].time}
                    {timed[i].game ? null : <span className="dim" title="no kill time from the game: the recording's length"> *</span>}
                  </td>
                  <td className="num">{own(f) ? num(own(f)!.dealtTotal) : <span className="dim">…</span>}</td>
                  <td className="num">{own(f) ? num(own(f)!.takenTotal) : num(f.taken)}</td>
                  <td>
                    {words[i] === "fell" ? <span className="pink">fell</span> : words[i]}
                    {i === trip.length - 1 && end && end !== "died" ? <span className="dim">, then {end}</span> : null}
                    {i === at ? <span className="lime"> · opened here</span> : null}
                  </td>
                  <td>
                    <button className="link" onClick={() => open({ channel, id: f.id }, i === at ? t : null)}>
                      study it
                    </button>
                  </td>
                  <td>
                    <input type="checkbox" checked={picked.includes(f.id)} onChange={() => pick(f.id)} aria-label={`pick ${words[i]} ${i + 1}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">
          Pick two to line them up phase by phase.{" "}
          <button className="link" onClick={alone}>
            Study {words[at]} {at + 1} alone
          </button>
          , the one this was opened at{t ? `, at ${clock(t)}` : ""}.
        </p>
      </section>

      {points.length > 1 ? (
        <section className="panel" aria-label="the kill times across the trip">
          <TrendChart points={points} label={`${foe} in this trip`} open={(fid) => open({ channel, id: fid })} />
        </section>
      ) : null}

      <Together foe={foe} bytes={bytes} n={trip.length} reading={reading} go={go} start={() => setGo(true)} />
    </div>
  );
}

type Studied = Parameters<typeof across>[0][number]["s"];

/** Every recording of the trip read, its kills studied together, and each one's study by its id. */
function useTogether(channel: string, trip: FightMeta[], foe: string, go: boolean): { reading: Reading; byId: Map<string, Studied> } {
  const [state, setState] = useState<{ reading: Reading; byId: Map<string, Studied> }>({ reading: { state: "idle" }, byId: new Map() });
  const refs = useMemo(() => trip.map((f) => ({ channel, id: f.id })), [trip, channel]);
  useEffect(() => {
    if (!go) return;
    const c = new AbortController();
    setState({ reading: { state: "reading", done: 0, of: refs.length }, byId: new Map() });
    readKills(refs, c.signal, (done) => setState((was) => ({ ...was, reading: { state: "reading", done, of: refs.length } }))).then((r) => {
      if (!r) return;
      const byId = new Map(r.read.map((x) => [x.ref.id, x.s]));
      if (!r.read.length) return setState({ reading: { state: "error", message: r.failed ? "none of its recordings could be read" : `none of them was a kill of ${foe}` }, byId });
      setState({ reading: { state: "done", across: across(r.read), failed: r.failed }, byId });
    });
    return () => c.abort();
  }, [go, refs, foe]);
  return state;
}

/** The trip's recordings read together: where the player stood, and what the boss did in each stretch. */
function Together({ foe, bytes, n, reading, go, start }: { foe: string; bytes: number; n: number; reading: Reading; go: boolean; start(): void }) {
  return (
    <section className="panel" aria-label="the trip read together">
      <div className="panel-head">
        <h3>read together</h3>
        <span className="dim">where you stood and what {foe} did, over every kill of the trip</span>
      </div>
      <div className="across">
        {!go ? (
          <p>
            <button className="chip on primary" onClick={start}>
              read the trip's {n} recordings
            </button>{" "}
            <span className="dim">{(bytes / 1048576).toFixed(1)} MB from the relay</span>
          </p>
        ) : reading.state === "reading" ? (
          <p role="status">
            reading the recordings… <span className="dim">{`${reading.done} of ${reading.of}`}</span>
          </p>
        ) : reading.state === "error" ? (
          <p className="error">{reading.message}.</p>
        ) : reading.state === "done" ? (
          <AcrossResult a={reading.across} failed={reading.failed} name={foe} who="you" />
        ) : null}
      </div>
    </section>
  );
}
