import { useEffect, useState } from "react";
import { bossKey } from "../analysis/many";
import { COMPARES, DEMOS } from "../demos";
import { fetchChannels, fetchFights, type Channel, type FightMeta, type TimeEntry } from "../relay";
import type { FightRef } from "../url";

/** The front page: what Debrief is, the fights to try it on, and every page's public fights. */
export function Home({
  page,
  open,
  compare,
  openBoss,
  choosePage,
}: {
  page: string | null;
  open(channel: string, id: string): void;
  compare?(a: FightRef, b: FightRef): void;
  openBoss?(key: string, page?: string | null): void;
  choosePage(channel: string | null): void;
}) {
  return (
    <>
      <section className="panel intro">
        <p>
          outside.wiki's replays are for <em>watching</em> a fight. Debrief is for <em>studying</em> one: every attack named from the weapon and
          its animation, the ticks your weapon was ready and nothing happened, the damage both ways, your prayers and the boss's moves, all on one
          timeline you can scrub, zoom and share as a link. Hold two kills of one boss against each other and it lines them up phase by phase, to
          show where one was quicker; or read all of a page's kills of a boss together, beside everyone's times.
        </p>
      </section>
      <section className="panel">
        <div className="panel-head">
          <h2>try it on</h2>
          <span className="dim">sburb's own fights</span>
        </div>
        <ul className="demos">
          {DEMOS.map((d) => (
            <li key={d.id}>
              <button className="demo" onClick={() => open(d.channel, d.id)}>
                <span className="demo-title">{d.title}</span>
                <span className="dim">{d.note}</span>
              </button>
            </li>
          ))}
          {compare
            ? COMPARES.map((c) => (
                <li key={c.a + c.b}>
                  <button className="demo demo-compare" onClick={() => compare({ channel: c.channel, id: c.a }, { channel: c.channel, id: c.b })}>
                    <span className="demo-title">
                      <span className="side side-a">A</span>
                      <span className="side side-b">B</span>
                      {c.title}
                    </span>
                    <span className="dim">{c.note}</span>
                  </button>
                </li>
              ))
            : null}
          {openBoss ? (
            <li>
              <button className="demo" onClick={() => openBoss("nex", "sburb")}>
                <span className="demo-title">Nex, every kill of sburb's</span>
                <span className="dim">the times over the weeks, where they stood, each phase kill by kill</span>
              </button>
            </li>
          ) : null}
        </ul>
      </section>
      <Pages page={page} open={open} choosePage={choosePage} openBoss={openBoss} />
    </>
  );
}

function Pages({
  page,
  open,
  choosePage,
  openBoss,
}: {
  page: string | null;
  open(channel: string, id: string): void;
  choosePage(channel: string | null): void;
  openBoss?(key: string, page?: string | null): void;
}) {
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetchChannels()
      .then((c) => live && setChannels(c))
      .catch((e) => live && setErr(String(e?.message || e)));
    return () => {
      live = false;
    };
  }, []);
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>every page's fights</h2>
        <span className="dim">public fights on outside.wiki, from its relay</span>
        {openBoss ? (
          <button className="chip" onClick={() => openBoss("")}>
            or by boss
          </button>
        ) : null}
      </div>
      {err ? <p className="error">the relay didn't answer ({err})</p> : null}
      {!channels && !err ? <p className="empty">asking the relay…</p> : null}
      {channels ? (
        <ul className="chips">
          {channels.map((c) => (
            <li key={c.channel}>
              <button className={"chip" + (c.channel === page ? " on" : "")} aria-pressed={c.channel === page} onClick={() => choosePage(c.channel === page ? null : c.channel)}>
                {c.name || c.channel}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {page ? <PageFights channel={page} open={open} openBoss={openBoss} /> : null}
    </section>
  );
}

function PageFights({ channel, open, openBoss }: { channel: string; open(channel: string, id: string): void; openBoss?(key: string, page?: string | null): void }) {
  const [data, setData] = useState<{ fights: FightMeta[]; history: TimeEntry[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    setErr(null);
    fetchFights(channel)
      .then((d) => live && setData(d))
      .catch((e) => live && setErr(String(e?.message || e)));
    return () => {
      live = false;
    };
  }, [channel]);
  if (err) return <p className="error">their fights didn't come ({err})</p>;
  if (!data) return <p className="empty">reading their fights…</p>;
  if (!data.fights.length) return <p className="empty">no public fights on their page yet.</p>;
  const byBoss = new Map<string, FightMeta[]>();
  for (const x of data.fights) {
    const k = x.label || x.foe || "a fight";
    if (!byBoss.has(k)) byBoss.set(k, []);
    byBoss.get(k)!.push(x);
  }
  return (
    <div className="page-fights">
      {[...byBoss].map(([boss, list]) => (
        <div key={boss} className="boss-group">
          <h3>
            {boss} <span className="dim">· {list.length}</span>
            {openBoss ? (
              <>
                {" "}
                <button className="link boss-link" onClick={() => openBoss(bossKey(boss), channel)}>
                  every kill →
                </button>
              </>
            ) : null}
          </h3>
          <table className="fights">
            <tbody>
              {list.map((x) => (
                <tr key={x.id}>
                  <td>
                    <button className="link" onClick={() => open(channel, x.id)}>
                      {new Date(x.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}{" "}
                      {new Date(x.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                    </button>
                  </td>
                  <td className="num">{x.times?.[0]?.time ?? `${Math.round(x.ticks * 0.6)} s`}</td>
                  <td className="dim">{x.died ? "died" : x.best ? "a best" : x.kept ? "kept" : ""}</td>
                  <td className="num dim">{Math.round(x.size / 1024)} KB</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
