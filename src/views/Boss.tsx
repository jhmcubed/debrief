import { useEffect, useMemo, useState } from "react";
import { across, board, bossKey, bosses, isBoss, trend, type Across, type BoardRow } from "../analysis/many";
import { clock } from "../analysis/times";
import { DEMOS } from "../demos";
import { readFight } from "../read";
import { fetchAllPages, type FightMeta, type PageData } from "../relay";
import type { FightRef } from "../url";
import { Heatmap, Timings, TrendChart } from "./bossCharts";

// Every page's lists, once every few minutes at most (the board reads lists, never recordings).
let ALL: { fetcher: typeof fetch; at: number; p: Promise<{ pages: PageData[]; missed: number }> } | null = null;
const FRESH_MS = 5 * 60_000;

function usePages() {
  const [state, setState] = useState<{ pages: PageData[]; missed: number } | { error: string } | { done: number; of: number } | null>(null);
  useEffect(() => {
    let live = true;
    if (!ALL || ALL.fetcher !== fetch || Date.now() - ALL.at > FRESH_MS)
      ALL = { fetcher: fetch, at: Date.now(), p: fetchAllPages(fetch, (done, of) => live && setState({ done, of })) };
    const mine = ALL;
    mine.p
      .then((r) => live && setState(r))
      .catch((e) => {
        if (ALL === mine) ALL = null;
        if (live) setState({ error: String(e?.message || e) });
      });
    return () => {
      live = false;
    };
  }, []);
  return state;
}

export interface BossProps {
  /** the boss's key, or "" for every boss */
  boss: string;
  /** the page whose kills are read across */
  page: string | null;
  openBoss(key: string, page?: string | null): void;
  open(r: FightRef): void;
  compare(a: FightRef, b: FightRef): void;
}

/** One boss across every page's kills: the times board, one page's trend, and that page's kills read together. */
export function Boss(props: BossProps) {
  const data = usePages();
  if (!data || "done" in data)
    return (
      <div className="panel loading" role="status">
        reading every page's fights… {data ? <span className="dim">{`${data.done} of ${data.of} pages`}</span> : null}
      </div>
    );
  if ("error" in data) return <p className="panel error">the relay didn't answer ({data.error})</p>;
  return props.boss ? <BossView {...props} pages={data.pages} missed={data.missed} /> : <BossIndex pages={data.pages} openBoss={props.openBoss} />;
}

function BossIndex({ pages, openBoss }: { pages: PageData[]; openBoss(key: string): void }) {
  const list = useMemo(() => bosses(pages), [pages]);
  return (
    <section className="panel" aria-label="every boss">
      <div className="panel-head">
        <h2>every boss</h2>
        <span className="dim">on outside.wiki's public pages, the most recorded first</span>
      </div>
      <table className="fights boss-index">
        <thead>
          <tr>
            <th scope="col">boss</th>
            <th scope="col" className="num">
              kill times
            </th>
            <th scope="col" className="num">
              public fights
            </th>
            <th scope="col" className="num">
              pages
            </th>
          </tr>
        </thead>
        <tbody>
          {list.map((b) => (
            <tr key={b.key}>
              <td>
                <button className="link" onClick={() => openBoss(b.key)}>
                  {b.name}
                </button>
              </td>
              <td className="num">{b.kills || <span className="dim">0</span>}</td>
              <td className="num">{b.fights}</td>
              <td className="num">{b.pages}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const day = (at: number) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function BossView({ boss, page, pages, missed, openBoss, open, compare }: BossProps & { pages: PageData[]; missed: number }) {
  const key = bossKey(boss);
  const rows = useMemo(() => board(pages, key), [pages, key]);
  const summary = useMemo(() => bosses(pages).find((b) => b.key === key) ?? null, [pages, key]);
  const name = summary?.name ?? boss;
  // the pages with anything of this boss: kill times or public fights
  const withIt = useMemo(
    () =>
      pages
        .map((p) => ({ p, times: rows.filter((r) => r.channel === p.channel).length, fights: p.fights.filter((f) => isBoss(f, key)) }))
        .filter((x) => x.times || x.fights.length)
        .sort((a, b) => b.times + b.fights.length - (a.times + a.fights.length)),
    [pages, rows, key],
  );
  const chosen = withIt.find((x) => x.p.channel === page) ?? withIt[0] ?? null;
  return (
    <div className="boss">
      <section className="panel summary" aria-label={`${name} across every page`}>
        <div className="summary-head">
          <h2>{name}</h2>
          <span className="dim">
            {rows.length} kill time{rows.length === 1 ? "" : "s"} and {summary?.fights ?? 0} public fight{summary?.fights === 1 ? "" : "s"} across {withIt.length}{" "}
            page{withIt.length === 1 ? "" : "s"}
            {missed ? ` (${missed} page${missed === 1 ? "" : "s"} didn't answer)` : ""}
          </span>
          <span className="watch">
            <button className="link" onClick={() => openBoss("")}>
              every boss
            </button>
          </span>
        </div>
      </section>
      <Board rows={rows} name={name} open={open} compare={compare} />
      {chosen ? (
        <PagePart key={chosen.p.channel + key} page={chosen.p} others={withIt.map((x) => x.p)} fights={chosen.fights} rows={rows} name={name} bossKey={key} choose={(c) => openBoss(key, c)} open={open} />
      ) : null}
    </div>
  );
}

/** Everyone's recorded times, fastest first; two with their fights still up open in Compare. */
function Board({ rows, name, open, compare }: { rows: BoardRow[]; name: string; open(r: FightRef): void; compare(a: FightRef, b: FightRef): void }) {
  const [bestOnly, setBestOnly] = useState(false);
  const [picked, setPicked] = useState<BoardRow[]>([]);
  const shown = bestOnly ? rows.filter((r) => r.best) : rows;
  const pick = (r: BoardRow) =>
    setPicked((was) => (was.includes(r) ? was.filter((x) => x !== r) : [...was, r].slice(-2)));
  const go = () => {
    // (A is the slower: the one studied, the quicker drawn on its clock)
    const [x, y] = [...picked].sort((a, b) => b.sec - a.sec);
    compare({ channel: x.channel, id: x.id! }, { channel: y.channel, id: y.id! });
  };
  return (
    <section className="panel" aria-label="every recorded time">
      <div className="panel-head">
        <h3>every recorded time</h3>
        <span className="dim">the game's own kill times, from every page's history</span>
        <button className={"chip" + (bestOnly ? " on" : "")} aria-pressed={bestOnly} onClick={() => setBestOnly(!bestOnly)}>
          each page's quickest
        </button>
        <button className="chip on board-go primary" disabled={picked.length !== 2} onClick={go}>
          compare the two picked
        </button>
      </div>
      {shown.length ? (
        <div className="board-scroll">
          <table className="fights board">
            <thead>
              <tr>
                <th scope="col" className="num">
                  #
                </th>
                <th scope="col">page</th>
                <th scope="col" className="num">
                  time
                </th>
                <th scope="col">when</th>
                <th scope="col" className="num">
                  PB then
                </th>
                <th scope="col">fight</th>
                <th scope="col">pick</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={`${r.channel}-${r.id ?? r.at}-${i}`} className={picked.includes(r) ? "picked" : undefined}>
                  <td className="num dim">{i + 1}</td>
                  <td>
                    {r.name}
                    {r.best && !bestOnly ? <span className="lime"> · quickest</span> : null}
                  </td>
                  <td className="num">{r.time}</td>
                  <td className="dim">{day(r.at)}</td>
                  <td className="num dim">{r.pb ?? ""}</td>
                  <td>
                    {r.open ? (
                      <button className="link" onClick={() => open({ channel: r.channel, id: r.id! })}>
                        study it
                      </button>
                    ) : (
                      <span className="dim">{r.id ? "not public" : "not recorded"}</span>
                    )}
                  </td>
                  <td>
                    {r.open ? (
                      <input type="checkbox" checked={picked.includes(r)} onChange={() => pick(r)} aria-label={`pick ${r.name}'s ${r.time}`} />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">
          No page's history has a kill time for {name} yet (the relay keeps the times the game prints; some bosses' lines aren't read
          there). Its public fights are read below, page by page.
        </p>
      )}
      <p className="note">Pick two whose fights are still up to line them up phase by phase. A fight's time outlives its recording.</p>
    </section>
  );
}

/** One page's times at the boss over the weeks, and its fights read together. */
function PagePart({
  page,
  others,
  fights,
  rows,
  name,
  bossKey: key,
  choose,
  open,
}: {
  page: PageData;
  others: PageData[];
  fights: FightMeta[];
  rows: BoardRow[];
  name: string;
  bossKey: string;
  choose(channel: string): void;
  open(r: FightRef): void;
}) {
  const points = useMemo(() => trend(rows, page.channel), [rows, page.channel]);
  return (
    <section className="panel" aria-label={`${page.name}'s ${name}`}>
      <div className="panel-head">
        <h3>one page's kills</h3>
        <ul className="chips" aria-label="whose">
          {others.map((p) => (
            <li key={p.channel}>
              <button className={"chip" + (p.channel === page.channel ? " on" : "")} aria-pressed={p.channel === page.channel} onClick={() => choose(p.channel)}>
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {points.length ? (
        <TrendChart points={points} label={`${page.name}'s ${name} times`} open={(id) => open({ channel: page.channel, id })} />
      ) : (
        <p className="empty">no kill times of {name} in {page.name}'s history.</p>
      )}
      <AcrossPart page={page} fights={fights} name={name} bossKey={key} />
    </section>
  );
}

/**
 * Recordings read one after another, the kills kept (a fight the boss wasn't killed in has no stretches to set beside
 * the others), and how many couldn't be read; null when stopped.
 */
export async function readKills(
  refs: FightRef[],
  signal: AbortSignal,
  onStep: (done: number) => void,
): Promise<{ read: Parameters<typeof across>[0]; failed: number } | null> {
  const read: Parameters<typeof across>[0] = [];
  let failed = 0;
  for (const [i, ref] of refs.entries()) {
    if (signal.aborted) return null;
    try {
      const r = await readFight(ref, { signal, keep: false });
      if (r.study.kill || r.study.main?.diedAt != null) read.push({ ref, s: r.study });
    } catch {
      if (signal.aborted) return null;
      failed++;
    }
    onStep(i + 1);
  }
  return { read, failed };
}

export type Reading = { state: "idle" } | { state: "reading"; done: number; of: number } | { state: "done"; across: Across; failed: number } | { state: "error"; message: string };

/** The page's recordings of the boss, read one after another and studied together. */
function AcrossPart({ page, fights, name, bossKey: key }: { page: PageData; fights: FightMeta[]; name: string; bossKey: string }) {
  const refs = useMemo(() => {
    const out: FightRef[] = fights.map((f) => ({ channel: page.channel, id: f.id }));
    // (the site's own copies of the page's demos, when the relay doesn't have them for everyone)
    for (const d of DEMOS) if (d.bundled && d.channel === page.channel && bossKey(d.boss) === key && !out.some((r) => r.id === d.id)) out.push({ channel: d.channel, id: d.id });
    return out;
  }, [page, fights, key]);
  const bytes = fights.reduce((n, f) => n + (f.size || 0), 0);
  const [reading, setReading] = useState<Reading>({ state: "idle" });
  const [ctl, setCtl] = useState<AbortController | null>(null);
  useEffect(() => () => ctl?.abort(), [ctl]);
  const start = async () => {
    const c = new AbortController();
    setCtl(c);
    setReading({ state: "reading", done: 0, of: refs.length });
    const r = await readKills(refs, c.signal, (done) => setReading({ state: "reading", done, of: refs.length }));
    if (!r) return;
    if (!r.read.length) return setReading({ state: "error", message: r.failed ? "none of them could be read" : `none of them was a kill of ${name}` });
    setReading({ state: "done", across: across(r.read), failed: r.failed });
  };
  if (!refs.length) return <p className="empty">{page.name} has no public fights of {name} to read.</p>;
  return (
    <div className="across">
      {reading.state === "idle" ? (
        <p>
          <button className="chip on primary" onClick={start}>
            read {page.name}'s {refs.length} {name} fight{refs.length === 1 ? "" : "s"}
          </button>{" "}
          <span className="dim">
            {bytes ? `${(bytes / 1048576).toFixed(1)} MB from the relay, ` : ""}to see where they stood and what the boss did, over all of them
          </span>
        </p>
      ) : reading.state === "reading" ? (
        <p role="status">
          reading the fights… <span className="dim">{`${reading.done} of ${reading.of}`}</span>
        </p>
      ) : reading.state === "error" ? (
        <p className="error">{reading.message}.</p>
      ) : (
        <AcrossResult a={reading.across} failed={reading.failed} name={name} who={page.name} />
      )}
    </div>
  );
}

export function AcrossResult({ a, failed, name, who }: { a: Across; failed: number; name: string; who: string }) {
  const quickest = a.kills.reduce((m, k) => (k.sec < m.sec ? k : m));
  return (
    <>
      <p className="note across-note">
        {a.kills.length} kill{a.kills.length === 1 ? "" : "s"} of {name} read
        {failed ? `, ${failed} that couldn't be` : ""}. The quickest: {quickest.time ?? clock(quickest.ticks)}.
      </p>
      <div className="across-grid">
        <Heatmap heat={a.heat} label={`where ${who} stood, over ${a.kills.length} kills`} />
        <Timings a={a} name={name} />
      </div>
    </>
  );
}
