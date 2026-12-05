import { useCallback, useEffect, useMemo, useState } from "react";
import { bossKey } from "../analysis/many";
import { LOG_KINDS, type LogKind, type Study as StudyData } from "../analysis/study";
import { clock } from "../analysis/times";
import { ME, foeIndexAt, prayersAt, weaponAt } from "../recording/fight";
import { replayUrl } from "../relay";
import { ReplayPane } from "../replay/ReplayPane";
import { useTimelineKeys } from "@jhmcubed/timeline/keys";
import { createTimeline, RATES, useTimeline, type Timeline as TL } from "@jhmcubed/timeline/store";
import { Timeline } from "@jhmcubed/timeline/Timeline";
import { VirtualList } from "@jhmcubed/timeline/VirtualList";
import type { FightRef } from "../url";
import { ComparePick } from "./ComparePick";
import { CoachPanel } from "./Coach";
import { stepWord, useTrip } from "../trip";
import { fightLanes, jumps, rulerFormat, tickTitle } from "./fightLanes";

export interface StudyProps {
  study: StudyData;
  channel: string;
  id: string;
  /** where the address said to start */
  t?: number | null;
  zoom?: [number, number] | null;
  /** the playhead or the view moved (for the address) */
  onMove?(t: number, zoom: [number, number]): void;
  /** the 3D view open at the start, and when it opens or closes (for the address) */
  three?: boolean;
  onThree?(open: boolean): void;
  /** whether the relay still has the fight (else it's the site's own copy, and outside.wiki can't show it) */
  relayHasIt?: boolean;
  /** where it was read from, and how long that took */
  source?: string;
  loadMs?: number;
  /** another kill was picked to hold this one against */
  onCompare?(r: FightRef): void;
  /** to the boss across every kill (by its key) */
  onBoss?(boss: string): void;
  /** a kill of a trip: to the whole trip (null), or to another of its recordings */
  onTrip?(r: FightRef | null): void;
}

/** The address follows the playhead and the view, a few times a second at most. */
export function useFollow(tl: TL, onMove?: (t: number, zoom: [number, number]) => void) {
  useEffect(() => {
    if (!onMove) return;
    let timer = 0;
    const off = tl.subscribe(() => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const s = tl.get();
        onMove(Math.floor(s.t), [s.from, s.to]);
      }, 400);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [tl, onMove]);
}

/**
 * A phone's width (the stylesheet's own): there the 3D view starts closed, since it would put the timeline a screen
 * down and fetch the game's files over a phone's data. "3D here" still opens it.
 */
const phone = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 760px)").matches;

export function Study({ study, channel, id, t, zoom, onMove, three, onThree, relayHasIt, source, loadMs, onCompare, onBoss, onTrip }: StudyProps) {
  const f = study.fight;
  const tl = useMemo(
    () => createTimeline(f.ticks - 1, { t: t ?? 0, from: zoom?.[0], to: zoom?.[1] }),
    // (a new timeline only for a new fight: the address's t and zoom are where it starts, not what it follows)
    [study],
  );
  useEffect(() => () => tl.dispose(), [tl]);
  const lanes = useMemo(() => fightLanes(study), [study]);
  const jump = useMemo(() => jumps(study), [study]);
  // (open from the start when the address has it open, as it does unless it says 3d=0, outside.wiki can show the
  // fight, and the screen isn't a phone's; one it can't show starts closed, and "3D here" says why)
  const [open3d, setOpen3d] = useState(() => !!three && relayHasIt !== false && !phone());
  const [picking, setPicking] = useState(false);
  const show3d = useCallback(
    (open: boolean) => {
      setOpen3d(open);
      onThree?.(open);
    },
    [onThree],
  );

  useFollow(tl, onMove);

  const keys = useMemo(
    () => ({
      n: () => {
        const now = Math.floor(tl.get().t);
        const next = jump.lost.find((x) => x > now);
        if (next != null) (tl.seek(next), tl.reveal(next));
      },
      p: () => {
        const now = Math.floor(tl.get().t);
        const prev = [...jump.lost].reverse().find((x) => x < now);
        if (prev != null) (tl.seek(prev), tl.reveal(prev));
      },
      "3": () => show3d(!open3d),
      c: () => onCompare && setPicking((p) => !p),
      d: () => {
        if (jump.myDeath != null) {
          const at = Math.max(0, jump.myDeath - 20);
          tl.seek(at);
          tl.set({ from: at - 5, to: jump.myDeath + 10 });
        }
      },
    }),
    [tl, jump, show3d, open3d, onCompare],
  );
  useTimelineKeys(tl, keys);

  return (
    <div className="study">
      <Summary
        study={study}
        channel={channel}
        id={id}
        tl={tl}
        source={source}
        loadMs={loadMs}
        open3d={open3d}
        show3d={show3d}
        picking={onCompare ? picking : null}
        pick={setPicking}
        onBoss={onBoss}
      />
      <CoachPanel study={study} channel={channel} id={id} tl={tl} open={relayHasIt !== false && !!channel && !!id} />
      {onTrip && relayHasIt !== false ? <TripStrip channel={channel} id={id} onTrip={onTrip} /> : null}
      {onCompare && picking ? <ComparePick study={study} channel={channel} id={id} onCompare={onCompare} onClose={() => setPicking(false)} /> : null}
      <Controls tl={tl} lostCount={jump.lost.length} />
      {open3d ? <ReplayPane tl={tl} channel={channel} id={id} relayHasIt={relayHasIt} onClose={() => show3d(false)} /> : null}
      <div className="panel timeline-panel">
        <Timeline tl={tl} lanes={lanes} format={rulerFormat} title={tickTitle} label={`${study.name} timeline`} />
        <p className="note keys">
          click or drag to move · shift-drag to select · wheel to zoom, shift-wheel to pan · space plays · ← → a tick
          (shift: ten) · [ ] speed · n / p next or last lost tick{jump.myDeath != null ? " · d the 20 ticks before you fell" : ""} · 0 all of it · 3
          the 3D view{onCompare ? " · c compare with another kill" : ""}
        </p>
      </div>
      <div className="study-bottom">
        <AtTick tl={tl} study={study} />
        <Log tl={tl} study={study} />
      </div>
    </div>
  );
}

function Summary({
  study,
  channel,
  id,
  tl,
  source,
  loadMs,
  open3d,
  show3d,
  picking,
  pick,
  onBoss,
}: {
  study: StudyData;
  channel: string;
  id: string;
  tl: TL;
  source?: string;
  loadMs?: number;
  open3d: boolean;
  show3d(open: boolean): void;
  /** whether the compare picker is open (null: there's nothing to compare with here) */
  picking: boolean | null;
  pick(open: boolean): void;
  onBoss?(boss: string): void;
}) {
  const f = study.fight;
  const k = study.kill;
  const date = f.header.startedMs ? new Date(f.header.startedMs).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
  const t = useTimeline(tl, (s) => Math.floor(s.t));
  const died = f.deaths.some((d) => d.who === ME);
  const d = study.damage;
  return (
    <section className="panel summary" aria-label="the fight in numbers">
      <div className="summary-head">
        <h2>
          {study.name} <span className="dim">· {f.header.player || channel}</span>
        </h2>
        <span className="dim">{date}</span>
        {onBoss ? (
          <button className="link" onClick={() => onBoss(bossKey(study.name))}>
            every {study.name} kill →
          </button>
        ) : null}
        <span className="watch">
          {picking != null ? (
            <button className={"chip" + (picking ? " on" : "")} aria-pressed={picking} onClick={() => pick(!picking)}>
              compare with…
            </button>
          ) : null}
          <button className={"chip" + (open3d ? " on" : "")} aria-pressed={open3d} onClick={() => show3d(!open3d)}>
            3D here
          </button>
          <a href={replayUrl(channel, id, t)} target="_blank" rel="noreferrer">
            watch tick {t} in 3D on outside.wiki ↗
          </a>
        </span>
      </div>
      <dl className="stats">
        <div>
          <dt>time</dt>
          <dd>
            {k ? k.time : clock(study.length)}
            {k?.pb ? <span className="dim"> · best {k.pb}</span> : null}
            {k?.best ? <span className="lime"> · a best</span> : null}
            {!k ? <span className="dim"> (by the recording)</span> : null}
          </dd>
        </div>
        <div>
          <dt>attacks</dt>
          <dd>
            {study.attacks.length}
            <span className="dim">
              {" "}
              · {study.counts.slice(0, 3).map((c) => `${c.n} ${c.name}${c.sure ? "" : " (?)"}`).join(", ")}
            </span>
          </dd>
        </div>
        <div>
          <dt>lost ticks</dt>
          <dd>
            <span className={study.lost.lost ? "pink" : "lime"}>{study.lost.lost}</span>
            <span className="dim"> · {(study.lost.lost * 0.6).toFixed(1)} s · {study.lost.noTarget} with nothing to hit</span>
          </dd>
        </div>
        <div>
          <dt>dealt</dt>
          <dd>
            {d.dealtTotal}
            <span className="dim">
              {" "}
              in {d.hits} hits · max {d.maxHit}
              {d.barTotal ? ` · ${d.barTotal} to a shield` : ""}
            </span>
          </dd>
        </div>
        <div>
          <dt>taken</dt>
          <dd>
            {d.takenTotal}
            {died ? <span className="pink"> · you died</span> : null}
          </dd>
        </div>
        {study.times.splits.length ? (
          <div>
            <dt>splits</dt>
            <dd>{study.times.splits.length}</dd>
          </div>
        ) : null}
      </dl>
      <p className="note">
        Hits as recorded: in a crowd the game shows only a few hitsplats at once, so damage is a floor, not a total. A lost tick is one where your
        weapon was ready, your target was alive and in sight, and no attack began. Read from {source ?? "the relay"}
        {loadMs != null ? ` in ${Math.round(loadMs)} ms` : ""}.
      </p>
    </section>
  );
}

export function Controls({ tl, lostCount = 0 }: { tl: TL; lostCount?: number }) {
  const playing = useTimeline(tl, (s) => s.playing);
  const rate = useTimeline(tl, (s) => s.rate);
  const t = useTimeline(tl, (s) => Math.floor(s.t));
  return (
    <div className="controls" role="toolbar" aria-label="playback">
      <button className="chip" onClick={() => tl.seek(0)} aria-label="to the start">
        ⏮
      </button>
      <button className="chip" onClick={() => tl.seek(t - 1)} aria-label="a tick back">
        ◀
      </button>
      <button className="chip on play primary" onClick={() => tl.toggle()} aria-label={playing ? "pause" : "play"}>
        {playing ? "pause" : "play"}
      </button>
      <button className="chip" onClick={() => tl.seek(t + 1)} aria-label="a tick on">
        ▶
      </button>
      <span className="tick-readout">
        {tickTitle(t)} <span className="dim">of {clock(tl.length)}</span>
      </span>
      <span className="rates" role="group" aria-label="speed">
        {RATES.map((r) => (
          <button key={r} className={"chip" + (r === rate ? " on" : "")} aria-pressed={r === rate} onClick={() => tl.set({ rate: r })}>
            {r}×
          </button>
        ))}
      </span>
      <button className="chip" onClick={() => tl.set({ from: 0, to: tl.length })}>
        all of it
      </button>
      {lostCount ? <span className="dim">{lostCount} stretches of lost ticks</span> : null}
    </div>
  );
}

/** What was true at the playhead's tick (read through `at` when the playhead is another fight's clock). */
export function AtTick({ tl, study, at, label }: { tl: TL; study: StudyData; at?: (t: number) => number; label?: string }) {
  const t = useTimeline(tl, (s) => Math.max(0, Math.min(study.fight.ticks - 1, Math.floor(at ? at(s.t) : s.t))));
  const f = study.fight;
  const weapon = weaponAt(f, t);
  const target = f.me.target[t];
  const foe = target >= 0 ? f.foes.find((x) => x.index === target) : null;
  const fi = foe ? foeIndexAt(foe, t) : -1;
  const prayers = prayersAt(f, t).map((p) => p.toLowerCase().replace(/_/g, " "));
  return (
    <section className="panel at-tick" aria-label={label ? `${label} at this tick` : "at this tick"} aria-live="off">
      <h3>
        {label ? <span className={"side side-" + label.toLowerCase()}>{label}</span> : null}at {tickTitle(t)}
      </h3>
      <dl>
        <dt>hitpoints</dt>
        <dd>
          {f.me.hp[t]} / {f.me.hpMax[t]}
        </dd>
        <dt>prayer</dt>
        <dd>
          {f.me.pray[t]} / {f.me.prayMax[t]}
        </dd>
        <dt>special</dt>
        <dd>{f.me.spec[t]}%</dd>
        <dt>wielding</dt>
        <dd>{weapon >= 0 ? f.itemNames[weapon] ?? `item ${weapon}` : "nothing"}</dd>
        <dt>praying</dt>
        <dd>{prayers.length ? prayers.join(", ") : "nothing"}</dd>
        <dt>target</dt>
        <dd>
          {foe ? foe.name : target === -2 ? "a player" : "nobody"}
          {foe && fi >= 0 && !Number.isNaN(foe.hp[fi]) ? <span className="dim"> · {Math.round(foe.hp[fi] * 100)}%</span> : null}
        </dd>
      </dl>
    </section>
  );
}

const ROW = 24;

function Log({ tl, study }: { tl: TL; study: StudyData }) {
  const [off, setOff] = useState<Set<LogKind>>(() => new Set(["chat"]));
  const rows = useMemo(() => study.log.filter((r) => !off.has(r.kind)), [study, off]);
  const t = useTimeline(tl, (s) => Math.floor(s.t));
  // (the row at or just before the playhead)
  const at = useMemo(() => {
    let lo = 0,
      hi = rows.length - 1,
      best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].t <= t) ((best = mid), (lo = mid + 1));
      else hi = mid - 1;
    }
    return best;
  }, [rows, t]);
  const toggle = (k: LogKind) =>
    setOff((was) => {
      const next = new Set(was);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  return (
    <section className="panel log" aria-label="the tick log">
      <div className="log-head">
        <h3>tick log</h3>
        <ul className="chips" aria-label="show">
          {LOG_KINDS.map(({ kind, label }) => (
            <li key={kind}>
              <button className={"chip" + (off.has(kind) ? "" : " on")} aria-pressed={!off.has(kind)} onClick={() => toggle(kind)}>
                {label}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <VirtualList
        count={rows.length}
        rowHeight={ROW}
        height={300}
        follow={at}
        label="every line, by tick"
        render={(i) => {
          const r = rows[i];
          return (
            <button className={`log-row k-${r.kind}` + (r.t === t ? " now" : r.t > t ? " ahead" : "")} onClick={() => tl.seek(r.t)}>
              <span className="log-t">{r.t}</span>
              <span className="log-text">{r.text}</span>
            </button>
          );
        }}
      />
    </section>
  );
}

/**
 * A kill that's part of a trip says so, with the trip's other recordings a click away and the whole trip read side by
 * side (12/04/2026, Jace: "should debrief open the whole trip to analyze?"). Nothing shows for a fight alone.
 */
function TripStrip({ channel, id, onTrip }: { channel: string; id: string; onTrip(r: FightRef | null): void }) {
  const s = useTrip(channel, id);
  if (s.state !== "ready") return null;
  const { trip, at, visits } = s;
  const word = stepWord(trip[at], visits);
  const prev = trip[at - 1],
    next = trip[at + 1];
  return (
    <nav className="panel trip-strip" aria-label="its trip">
      <span>
        {word} {at + 1} of a trip of {trip.length}
      </span>
      <button className="chip on primary" onClick={() => onTrip(null)}>
        the whole trip
      </button>
      {prev ? (
        <button className="link" onClick={() => onTrip({ channel, id: prev.id })}>
          ‹ {stepWord(prev, visits)} {at}
        </button>
      ) : null}
      {next ? (
        <button className="link" onClick={() => onTrip({ channel, id: next.id })}>
          {stepWord(next, visits)} {at + 2} ›
        </button>
      ) : null}
    </nav>
  );
}
