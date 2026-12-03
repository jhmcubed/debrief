import { useEffect, useMemo } from "react";
import { align, type Alignment } from "../analysis/align";
import type { Study as StudyData } from "../analysis/study";
import { clock } from "../analysis/times";
import { useTimelineKeys } from "@jhmcubed/timeline/keys";
import { createTimeline, useTimeline, type Timeline as TL } from "@jhmcubed/timeline/store";
import { Timeline } from "@jhmcubed/timeline/Timeline";
import type { FightRef } from "../url";
import { compareLanes, rulerFormat, tickTitle } from "./fightLanes";
import { GhostMap } from "./GhostMap";
import { AtTick, Controls, useFollow } from "./Study";

export interface CompareProps {
  a: StudyData;
  b: StudyData;
  refA: FightRef;
  refB: FightRef;
  /** where the address said to start, on A's clock */
  t?: number | null;
  zoom?: [number, number] | null;
  onMove?(t: number, zoom: [number, number]): void;
  /** B becomes the one studied; `t` is where the playhead was, on B's clock */
  onSwap(t: number): void;
  /** back to A alone */
  onStop(): void;
}

/** Seconds of game time, a tick being 0.6 s: "12.6". */
const secs = (ticks: number) => (ticks * 0.6).toFixed(1);
/** A difference with its sign: "+3.0", "−10.2", "0.0". */
const signed = (ticks: number) => (ticks > 0 ? "+" : ticks < 0 ? "−" : "") + secs(Math.abs(ticks));

/**
 * Two kills of one boss, the second on the first's clock: lined up wherever both reached the same point, so the
 * lanes, the split table and the map all say where one was quicker than the other.
 */
export function Compare({ a, b, refA, refB, t, zoom, onMove, onSwap, onStop }: CompareProps) {
  const al = useMemo(() => align(a, b), [a, b]);
  const tl = useMemo(
    () => createTimeline(Math.max(a.fight.ticks - 1, Math.ceil(al.toA(b.fight.ticks - 1))), { t: t ?? 0, from: zoom?.[0], to: zoom?.[1] }),
    // (as the study's: the address's t and zoom are where it starts)
    [al],
  );
  useEffect(() => () => tl.dispose(), [tl]);
  const lanes = useMemo(() => compareLanes(a, b, al), [a, b, al]);
  useFollow(tl, onMove);
  const keys = useMemo(() => ({ s: () => onSwap(Math.max(0, Math.floor(al.toB(tl.get().t)))) }), [al, tl, onSwap]);
  useTimelineKeys(tl, keys);

  return (
    <div className="study compare">
      <CompareHead a={a} b={b} refA={refA} refB={refB} al={al} onSwap={() => keys.s()} onStop={onStop} />
      <Controls tl={tl} />
      <div className="panel timeline-panel">
        <Timeline tl={tl} lanes={lanes} format={rulerFormat} title={tickTitle} label={`${a.name}, A against B`} />
        <p className="note keys">
          A's clock: B's lanes are stretched or squeezed between the points both reached, so the same moment is in the same place · click or drag to
          move · wheel to zoom · space plays · ← → a tick · [ ] speed · 0 all of it · s swap
        </p>
      </div>
      <div className="compare-mid">
        <Splits al={al} tl={tl} a={a} />
        <GhostMap a={a} b={b} toB={al.toB} tl={tl} />
      </div>
      <div className="compare-bottom">
        <AtTick tl={tl} study={a} label="A" />
        <AtTick tl={tl} study={b} at={al.toB} label="B" />
      </div>
    </div>
  );
}

function CompareHead({ a, b, refA, refB, al, onSwap, onStop }: { a: StudyData; b: StudyData; refA: FightRef; refB: FightRef; al: Alignment; onSwap(): void; onStop(): void }) {
  // the verdict: the game's times when both have them, else the recordings' lengths
  const both = a.kill && b.kill;
  const diff = both ? Math.round((a.kill!.sec - b.kill!.sec) / 0.6) : a.length - b.length;
  const most = al.stretches.length > 1 ? al.stretches.reduce((m, s) => (Math.abs(span(s.a) - span(s.b)) > Math.abs(span(m.a) - span(m.b)) ? s : m)) : null;
  const mostDiff = most ? span(most.a) - span(most.b) : 0;
  return (
    <section className="panel summary compare-head" aria-label="the two fights">
      <ul className="sides">
        <Side side="A" s={a} r={refA} />
        <Side side="B" s={b} r={refB} />
      </ul>
      <p className="verdict">
        <span>
          {diff === 0 ? (
            <>the same time{both ? "" : " (by the recordings)"}</>
          ) : (
            <>
              A was <span className={diff < 0 ? "lime" : "pink"}>{clock(Math.abs(diff))}</span> {diff < 0 ? "faster" : "slower"}
              {both ? "" : " (by the recordings)"}
            </>
          )}
          {most && mostDiff ? <span className="dim"> · the most of it in {most.name}, {signed(mostDiff)} s</span> : null}
        </span>
        <span className="compare-actions">
          <button className="chip" onClick={onSwap}>
            swap A and B
          </button>
          <button className="chip" onClick={onStop}>
            study A alone
          </button>
        </span>
      </p>
    </section>
  );
}

function Side({ side, s, r }: { side: "A" | "B"; s: StudyData; r: FightRef }) {
  const f = s.fight;
  const date = f.header.startedMs ? new Date(f.header.startedMs).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
  return (
    <li>
      <span className={"side side-" + side.toLowerCase()}>{side}</span>
      <span className="side-name">{s.name}</span> <span className="dim">· {f.header.player || r.channel}</span>{" "}
      <span className="dim">· {date}</span> · {s.kill ? s.kill.time : <span className="dim">{clock(s.length)} by the recording</span>}
      {s.kill?.best ? <span className="lime"> · a best</span> : null}
    </li>
  );
}

const span = (x: [number, number]) => x[1] - x[0];

const BY: Record<string, (a: StudyData) => string> = {
  phases: (a) => `lined up by ${a.main?.name ?? "the boss"}'s phases: each stretch runs from the line that begins it to the next`,
  splits: () => "lined up by the rooms or waves both reached",
  "the kill": () => "lined up by the game's timer and the kill: no phases or rooms both reached",
  nothing: () => "nothing to line them up on (no kill line, no phases, no rooms both reached): they're side by side from their first ticks",
};

/** The stretches between anchors: how long each took in each fight, and where the difference grew. */
function Splits({ al, tl, a }: { al: Alignment; tl: TL; a: StudyData }) {
  const t = useTimeline(tl, (s) => Math.floor(s.t));
  const rows = useMemo(() => {
    let run = 0;
    return al.stretches.map((s) => {
      const d = span(s.a) - span(s.b);
      run += d;
      return { ...s, d, run };
    });
  }, [al]);
  const go = (from: number, to: number) => {
    tl.pause();
    tl.seek(from);
    tl.set({ from: from - Math.max(3, (to - from) * 0.15), to: to + Math.max(3, (to - from) * 0.15) });
  };
  const totalA = rows.reduce((n, r) => n + span(r.a), 0),
    totalB = rows.reduce((n, r) => n + span(r.b), 0);
  return (
    <section className="panel splits" aria-label="the split table">
      <h3>stretch by stretch</h3>
      {rows.length ? (
        <table className="split-table">
          <thead>
            <tr>
              <th scope="col">stretch</th>
              <th scope="col" className="num">
                A s
              </th>
              <th scope="col" className="num">
                B s
              </th>
              <th scope="col" className="num">
                A − B
              </th>
              <th scope="col" className="num">
                so far
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={t >= r.a[0] && t < r.a[1] ? "now" : undefined}>
                <th scope="row">
                  <button className="link" onClick={() => go(r.a[0], r.a[1])}>
                    {r.name}
                  </button>
                </th>
                <td className="num">{secs(span(r.a))}</td>
                <td className="num">{secs(span(r.b))}</td>
                <td className={"num " + (r.d < 0 ? "lime" : r.d > 0 ? "pink" : "dim")}>{signed(r.d)}</td>
                <td className={"num " + (r.run < 0 ? "lime" : r.run > 0 ? "pink" : "dim")}>{signed(r.run)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">
                <button className="link" onClick={() => go(rows[0].a[0], rows[rows.length - 1].a[1])}>
                  all of it
                </button>
              </th>
              <td className="num">{secs(totalA)}</td>
              <td className="num">{secs(totalB)}</td>
              <td className={"num " + (totalA < totalB ? "lime" : totalA > totalB ? "pink" : "dim")}>{signed(totalA - totalB)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      ) : null}
      <p className="note">{(BY[al.by] ?? BY.nothing)(a)}. Green is where A was quicker.</p>
    </section>
  );
}
