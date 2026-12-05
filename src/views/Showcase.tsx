import { useEffect, useMemo, useState } from "react";
import { study as studyOf, type Study as StudyData } from "../analysis/study";
import { clock } from "../analysis/times";
import { coach } from "../coach/coach";
import { bundledUrl, COMPARES, DEMOS } from "../demos";
import { loadFight } from "../recording/load";
import type { FightRef } from "../url";
import { createTimeline, useTimeline, type Timeline as TL } from "@jhmcubed/timeline/store";
import { Timeline } from "@jhmcubed/timeline/Timeline";
import type { Lane } from "@jhmcubed/timeline/lanes";
import { fightLanes, rulerFormat, tickTitle } from "./fightLanes";

/** The fight the front page plays: the quick Nex kill, from the site's own copy (no relay needed to show it working). */
const SHOWN = DEMOS[0];
/** The lanes it shows, of the study's: what the game did, what the player did, how it went. */
const SHOWN_LANES = ["phases", "foes", "attacks", "ticks", "dealt", "taken", "hp", "overheads"];
/** The lanes the line under it reads aloud as the playhead moves. */
const SAID = ["phases", "foes", "attacks", "ticks", "taken"];
const RATE = 2;
/** The other fights to try, in a line under the buttons (the slow Nex kill, the raid, Mad Angel). */
const MORE = DEMOS.slice(1).map((d) => [d, d.title === "The Fractured Archive" ? "a 28-minute, three-player raid" : d.title === "Nex, a slow kill" ? "a slow Nex kill" : d.title] as const);

/** The MCP server's tools (mcp/tools.ts), as Claude sees them. */
const TOOLS = [
  "find_player",
  "list_encounters",
  "personal_bests",
  "kill_history",
  "boss_activity",
  "hiscores",
  "recent_events",
  "coach_encounter",
  "compare_encounters",
  "practice_link",
  "recap_encounter",
];

const still = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The quick Nex kill, read and studied, or why not. */
function useShown(): { s: StudyData | null; failed: boolean } {
  const [s, setS] = useState<StudyData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    loadFight(bundledUrl(SHOWN), undefined, ctl.signal)
      .then(({ fight }) => !ctl.signal.aborted && setS(studyOf(fight)))
      .catch(() => !ctl.signal.aborted && setFailed(true));
    return () => ctl.abort();
  }, []);
  return { s, failed };
}

/**
 * The front page's first screen: what Debrief is for in a line, and a real fight playing on its real timeline beside
 * it (the quick Nex kill from the site's own copy, looping at 2×; still for anyone who's asked for less motion), with
 * what's under the playhead said underneath, its numbers, and the ways in.
 */
export function Showcase({
  open,
  compare,
  openBoss,
}: {
  open(channel: string, id: string): void;
  compare?(a: FightRef, b: FightRef): void;
  openBoss?(key: string, page?: string | null): void;
}) {
  const { s, failed } = useShown();
  const vs = COMPARES[0];
  return (
    <>
      <section className="panel hero" aria-label="debrief at work">
        <div className="hero-copy">
          <h2 className="hero-title">Where did the time go?</h2>
          <p className="hero-lede">
            Debrief reads a recorded Old School RuneScape boss fight <em>one 600 ms tick at a time</em>. Every attack is named from the weapon and its
            animation. Every tick your weapon sat ready and did nothing is lit up. The damage both ways, your prayers and the boss's moves sit on one
            timeline you can scrub, zoom and share as a link.
          </p>
          <div className="hero-acts">
            <button className="chip primary" onClick={() => open(SHOWN.channel, SHOWN.id)}>
              study this kill ▸
            </button>
            {compare ? (
              <button className="chip" onClick={() => compare({ channel: vs.channel, id: vs.a }, { channel: vs.channel, id: vs.b })}>
                hold a slow one against it
              </button>
            ) : null}
            {openBoss ? (
              <button className="chip" onClick={() => openBoss("")}>
                every boss
              </button>
            ) : null}
          </div>
          <p className="hero-more">
            or try{" "}
            {MORE.map(([d, words], i) => (
              <span key={d.id}>
                {i ? " · " : ""}
                <button className="link" onClick={() => open(d.channel, d.id)} title={`${d.title}: ${d.note}`}>
                  {words}
                </button>
              </span>
            ))}
          </p>
          {s ? <Numbers s={s} /> : null}
        </div>
        <figure className="hero-live">
          {s ? <Live s={s} /> : <Poster failed={failed} />}
        </figure>
      </section>
      <Features s={s} open={open} compare={compare} openBoss={openBoss} />
    </>
  );
}

function Poster({ failed }: { failed: boolean }) {
  return (
    <div className="hero-poster">
      <img src="og.jpg" alt="Debrief on a Nex kill: outside.wiki's 3D replay above a timeline of phases, attacks, lost ticks, damage and prayers" width={1200} height={630} />
      {failed ? null : <span className="hero-reading" role="status">reading the fight…</span>}
    </div>
  );
}

function Live({ s }: { s: StudyData }) {
  const tl = useMemo(() => createTimeline(s.fight.ticks - 1, { rate: RATE }), [s]);
  useEffect(() => () => tl.dispose(), [tl]);
  const lanes = useMemo(() => {
    const all = fightLanes(s);
    return SHOWN_LANES.map((id) => all.find((l) => l.id === id)).filter((l): l is Lane => !!l);
  }, [s]);

  // plays from the start, and again a moment after the end, while it's on screen (it never moves for anyone who's
  // asked for less motion: the play button is theirs)
  useEffect(() => {
    if (still()) return;
    let wait = 0;
    let shown = true;
    tl.play();
    const off = tl.subscribe(() => {
      const st = tl.get();
      if (!st.playing && st.t >= tl.length - 0.5 && !wait && shown)
        wait = window.setTimeout(() => {
          wait = 0;
          tl.seek(0);
          tl.play();
        }, 1800);
    });
    let io: IntersectionObserver | null = null;
    const el = document.querySelector(".hero-live");
    if (el && typeof IntersectionObserver === "function") {
      io = new IntersectionObserver(([e]) => {
        shown = e.isIntersecting;
        if (!shown) tl.pause();
        else if (tl.get().t < tl.length - 0.5) tl.play();
      });
      io.observe(el);
    }
    return () => {
      off();
      clearTimeout(wait);
      io?.disconnect();
      // (stopped, so a remount (React's strict mode does one) starts it again)
      tl.pause();
    };
  }, [tl]);

  return (
    <>
      <LiveBar s={s} tl={tl} />
      <Timeline tl={tl} lanes={lanes} format={rulerFormat} title={tickTitle} label={`${s.name} timeline, playing`} />
      <Said tl={tl} lanes={lanes} />
    </>
  );
}

function LiveBar({ s, tl }: { s: StudyData; tl: TL }) {
  const playing = useTimeline(tl, (x) => x.playing);
  const t = useTimeline(tl, (x) => Math.floor(x.t));
  return (
    <figcaption className="hero-bar">
      <button className="chip play" aria-label={playing ? "pause" : "play"} onClick={() => tl.toggle()}>
        {playing ? "❚❚" : "▶"}
      </button>
      <span className={"hero-rec" + (playing ? " on" : "")}>{playing ? `playing at ${RATE}×` : "paused"}</span>
      <span>
        {s.name} <span className="dim">· {SHOWN.channel}'s kill · {s.kill?.time ?? clock(s.length)}</span>
      </span>
      <span className="hero-clock">{tickTitle(t)}</span>
    </figcaption>
  );
}

/** What the lanes say about the tick under the playhead, as the hover box would. */
function Said({ tl, lanes }: { tl: TL; lanes: Lane[] }) {
  const t = useTimeline(tl, (x) => Math.floor(x.t));
  const said = lanes
    .filter((l) => SAID.includes(l.id))
    .map((l) => l.describe?.(t) ?? null)
    .filter((x): x is string => !!x);
  return (
    <p className="hero-said" aria-live="off">
      {said.length ? said.join("  ·  ") : " "}
    </p>
  );
}

function Numbers({ s }: { s: StudyData }) {
  const c = useMemo(() => coach(s), [s]);
  return (
    <dl className="stats hero-stats">
      <div>
        <dt>the kill</dt>
        <dd>
          {c.kill?.time ?? clock(c.length)} {c.kill?.pb ? <span className="dim">best {c.kill.pb}</span> : null}
        </dd>
      </div>
      <div>
        <dt>attacks, named</dt>
        <dd>
          {c.attacks}{" "}
          <span className="dim">{c.attackCounts.length === 1 ? c.attackCounts[0].name : c.attackCounts.slice(0, 2).map((a) => `${a.n} ${a.name}`).join(", ")}</span>
        </dd>
      </div>
      <div>
        <dt>lost ticks</dt>
        <dd>
          <span className="pink">{c.lostTicks}</span> <span className="dim">{(c.lostTicks * 0.6).toFixed(1)} s, weapon ready, idle</span>
        </dd>
      </div>
      <div>
        <dt>damage taken</dt>
        <dd>
          {c.damageTaken} <span className="dim">in {c.hitsTaken} hits</span>
        </dd>
      </div>
    </dl>
  );
}

/** What else it does, each with a way in: the comparison, every kill, the coach and the MCP server. */
function Features({
  s,
  open,
  compare,
  openBoss,
}: {
  s: StudyData | null;
  open(channel: string, id: string): void;
  compare?(a: FightRef, b: FightRef): void;
  openBoss?(key: string, page?: string | null): void;
}) {
  const c = useMemo(() => (s ? coach(s) : null), [s]);
  const vs = COMPARES[0];
  return (
    <section className="panel" aria-label="what it does">
      <div className="panel-head">
        <h2>what it does</h2>
        <span className="dim">a fight, two fights, every fight, and a coach</span>
      </div>
      <ul className="features">
        <li className="feature">
          <h3>A against B</h3>
          <p>Two kills of one boss, lined up phase by phase on one clock, so the stretch where one fell behind stands out.</p>
          {compare ? (
            <button className="link" onClick={() => compare({ channel: vs.channel, id: vs.a }, { channel: vs.channel, id: vs.b })}>
              where 1:24.60 went →
            </button>
          ) : null}
        </li>
        <li className="feature">
          <h3>every kill of a boss</h3>
          <p>Everyone's times on one board, your trend over the weeks, where you stood, and each phase kill by kill.</p>
          {openBoss ? (
            <button className="link" onClick={() => openBoss("nex", "sburb")}>
              every Nex kill of sburb's →
            </button>
          ) : null}
        </li>
        <li className="feature">
          <h3>the coach</h3>
          {c ? (
            <p>
              Reads the ticks for what's worth working on. On this kill: <span className="lime">{c.lostTicks} lost ticks</span>
              {c.lostStretches[0] ? `, the longest ${c.lostStretches[0].ticks} at ${clock(c.lostStretches[0].from)}` : ""}
              {c.practise ? `; worth practising from ${clock(c.practise.t)}` : ""}. A small model on Cloudflare Workers AI writes the recap from those
              numbers alone.
            </p>
          ) : (
            <p>Reads the ticks for what's worth working on: lost stretches, swaps that cost an attack, hits taken unprotected, and the moment to practise. A small model on Cloudflare Workers AI writes the recap from those numbers alone.</p>
          )}
          <button className="link" onClick={() => open(SHOWN.channel, SHOWN.id)}>
            coach this kill →
          </button>
        </li>
        <li className="feature">
          <h3>an MCP server for Claude</h3>
          <p>The same reading, as {TOOLS.length} tools any MCP client can call: ask Claude where your Nex kills lose time, and it reads the fights itself.</p>
          <ul className="tools" aria-label="its tools">
            {TOOLS.map((t) => (
              <li key={t}>
                <code>{t}</code>
              </li>
            ))}
          </ul>
          <a href="https://github.com/jhmcubed/debrief#the-coach-and-claude">set it up →</a>
        </li>
      </ul>
      <p className="built dim">
        React 19 · TypeScript · canvas lanes that redraw without React · recordings read in a Web Worker · 114 tests · Docker ·{" "}
        <a href="https://github.com/jhmcubed/debrief">the source</a>
      </p>
    </section>
  );
}
