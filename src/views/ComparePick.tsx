import { useEffect, useMemo, useState } from "react";
import type { Study as StudyData } from "../analysis/study";
import { seconds } from "../analysis/times";
import { DEMOS } from "../demos";
import { fetchFights, type FightMeta, type TimeEntry } from "../relay";
import { fightRef, type FightRef } from "../url";

interface Candidate {
  ref: FightRef;
  /** when, or what it is when that isn't known */
  when: string;
  time: string | null;
  sec: number;
  tag: string;
}

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/** The relay's fights of the same boss, on the same page. */
function fromRelay(channel: string, fights: FightMeta[], boss: string, not: string): Candidate[] {
  const out: Candidate[] = [];
  for (const x of fights) {
    if (x.id === not) continue;
    const time = x.times?.find((k) => norm(k.boss) === boss) ?? null;
    if (!time && norm(x.label) !== boss && norm(x.foe) !== boss) continue;
    const at = new Date(x.at);
    out.push({
      ref: { channel, id: x.id },
      when: `${at.toLocaleDateString(undefined, { month: "short", day: "numeric" })} ${at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`,
      time: time?.time ?? null,
      sec: time ? seconds(time.time) : Infinity,
      tag: x.died ? "died" : time?.best || x.best ? "a best" : x.kept ? "kept" : "",
    });
  }
  return out;
}

/** The page's best time at this boss, from its times history, when its fight is still there to read (the relay keeps a best). */
function bestOf(channel: string, history: TimeEntry[], boss: string, not: string): Candidate | null {
  let best: TimeEntry | null = null;
  for (const e of history)
    if (e.best && e.id && e.id !== not && norm(e.boss) === boss && (!best || seconds(e.time) < seconds(best.time))) best = e;
  return best ? { ref: { channel, id: best.id! }, when: "", time: best.time, sec: seconds(best.time), tag: "the best" } : null;
}

/**
 * Another kill to hold this one against: the same boss's fights on the same page (the relay's, and the site's own
 * demos), fastest first, or any fight by its address.
 */
export function ComparePick({ study, channel, id, onCompare, onClose }: { study: StudyData; channel: string; id: string; onCompare(r: FightRef): void; onClose(): void }) {
  const boss = norm(study.name);
  const [relay, setRelay] = useState<Candidate[] | null>(null);
  const [best, setBest] = useState<Candidate | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [bad, setBad] = useState(false);
  useEffect(() => {
    let live = true;
    fetchFights(channel)
      .then((d) => {
        if (!live) return;
        setRelay(fromRelay(channel, d.fights, boss, id));
        setBest(bestOf(channel, d.history, boss, id));
      })
      .catch((e) => live && setErr(String(e?.message || e)));
    return () => {
      live = false;
    };
  }, [channel, id, boss]);
  const list = useMemo(() => {
    const out = [...(relay ?? [])];
    for (const d of DEMOS)
      if (d.channel === channel && d.id !== id && norm(d.boss) === boss && !out.some((c) => c.ref.id === d.id))
        out.push({ ref: { channel: d.channel, id: d.id }, when: d.title, time: d.time, sec: seconds(d.time), tag: "a demo" });
    return out.sort((x, y) => x.sec - y.sec);
  }, [relay, channel, id, boss]);
  const fastest = list.find((c) => Number.isFinite(c.sec));
  // (one click: the page's best when its fight is still there, else the quickest kill that is)
  const one = best ?? fastest ?? null;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = fightRef(typed);
    if (!r || (r.channel === channel && r.id === id)) return setBad(true);
    onCompare(r);
  };
  return (
    <section className="panel compare-pick" aria-label="compare with another kill">
      <div className="panel-head">
        <h3>compare with another kill of {study.name}</h3>
        <span className="dim">it's drawn on this one's clock, lined up {study.phases.length ? "phase by phase" : "where both reached the same point"}</span>
        <button className="chip replay-close" onClick={onClose}>
          close
        </button>
      </div>
      {one ? (
        <p className="compare-best">
          <button className="chip on primary" onClick={() => onCompare(one.ref)}>
            {best ? "with the best" : "with the fastest here"}, {one.time}
          </button>{" "}
          <span className="dim">
            {best ? `the page's best ${study.name} kill` : study.kill?.pb ? `(the best, ${study.kill.pb}, isn't a fight the page still has)` : ""}
          </span>
        </p>
      ) : null}
      {err ? <p className="error">the relay didn't answer ({err})</p> : null}
      {!relay && !err ? <p className="empty">reading the page's fights…</p> : null}
      {list.length ? (
        <table className="fights">
          <tbody>
            {list.map((c) => (
              <tr key={c.ref.id}>
                <td>
                  <button className="link" onClick={() => onCompare(c.ref)}>
                    {c.when}
                  </button>
                </td>
                <td className="num">{c.time ?? "no kill"}</td>
                <td className="dim">{[c === fastest ? "fastest" : "", c.tag].filter(Boolean).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : relay ? (
        <p className="empty">no other kill of {study.name} on this page.</p>
      ) : null}
      <form className="compare-paste" onSubmit={submit}>
        <label>
          <span className="dim">or any fight's address </span>
          <input
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setBad(false);
            }}
            placeholder="outside.wiki/<page>/fight/<id>"
            aria-invalid={bad}
          />
        </label>
        <button className="chip" type="submit">
          compare
        </button>
        {bad ? <span className="error"> that isn't another fight's address</span> : null}
      </form>
    </section>
  );
}
