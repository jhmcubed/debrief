import { useMemo, useState } from "react";
import type { Study as StudyData } from "../analysis/study";
import { clock } from "../analysis/times";
import { coach, recapFacts } from "../coach/coach";
import { RELAY, replayUrl } from "../relay";
import type { Timeline as TL } from "@jhmcubed/timeline/store";

/**
 * The coach (coach/coach.ts) on the study page: the few things the ticks say are worth working on, each a tick to jump
 * to, the moment worth practising (outside.wiki's replay there, whose "play from here" hands it to OpenScim), and a
 * recap on request, written by the relay's small model from these same numbers (the relay's recap.ts), never from
 * anything typed.
 */
export function CoachPanel({ study, channel, id, tl, open }: { study: StudyData; channel: string; id: string; tl: TL; open: boolean }) {
  const c = useMemo(() => coach(study), [study]);
  const go = (t: number) => (tl.seek(t), tl.reveal(t));
  const at = (t: number, words?: string) => (
    <button className="link" onClick={() => go(t)} title={`to tick ${t}`}>
      {words ?? clock(t)}
    </button>
  );
  const unprotected = c.biggestHits.filter((h) => !h.protected);
  return (
    <section className="panel coach" aria-label="the coach">
      <div className="panel-head">
        <h3>the coach</h3>
        <span className="dim">what the ticks say is worth working on</span>
      </div>
      <ul className="coach-points">
        {c.lostStretches.length ? (
          <li>
            {c.lostTicks} lost ticks ({(c.lostTicks * 0.6).toFixed(1)} s). The longest:{" "}
            {c.lostStretches.map((x, i) => (
              <span key={x.from}>
                {i ? ", " : ""}
                {x.ticks} at {at(x.from)}
                {x.phase ? <span className="dim"> ({x.phase})</span> : null}
              </span>
            ))}
            .
          </li>
        ) : (
          <li>No lost ticks: every attack began as soon as the weapon was ready.</li>
        )}
        {c.weaponSwaps ? (
          <li>
            {c.weaponSwaps} weapon swap{c.weaponSwaps === 1 ? "" : "s"}
            {c.lostAfterSwaps ? `, and ${c.lostAfterSwaps} lost tick${c.lostAfterSwaps === 1 ? "" : "s"} just after them` : ", none of them cost an attack"}.
          </li>
        ) : null}
        <li>
          {c.damageTaken} damage taken in {c.hitsTaken} hits
          {c.damageTakenUnprotected ? (
            <>
              , <span className="pink">{c.damageTakenUnprotected} with no protection prayer up</span>
              {unprotected.length ? <> (the biggest {unprotected.map((h, i) => <span key={h.t}>{i ? ", " : ""}{h.amount} at {at(h.t)}</span>)})</> : null}
            </>
          ) : (
            ", all of it through a protection prayer"
          )}
          .{c.protectionOffTicks ? ` ${c.protectionOffTicks} ticks with the boss up and no protection prayer.` : ""}
        </li>
        {c.practise ? (
          <li>
            Worth practising: {at(c.practise.t, clock(c.practise.t))}, {c.practise.why}.{" "}
            {open ? (
              <a href={replayUrl(channel, id, c.practise.t)} target="_blank" rel="noreferrer">
                open it on outside.wiki
              </a>
            ) : null}
          </li>
        ) : null}
      </ul>
      {open ? <Recap channel={channel} id={id} facts={recapFacts(c)} /> : null}
    </section>
  );
}

type RecapState = { kind: "idle" } | { kind: "asking" } | { kind: "done"; text: string; model: string } | { kind: "failed"; why: string };

function Recap({ channel, id, facts }: { channel: string; id: string; facts: ReturnType<typeof recapFacts> }) {
  const [s, set] = useState<RecapState>({ kind: "idle" });
  const ask = async () => {
    set({ kind: "asking" });
    try {
      const r = await fetch(`${RELAY}/recap/${encodeURIComponent(channel)}/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ facts }),
      });
      const j = (await r.json().catch(() => ({}))) as { recap?: string; model?: string; error?: string };
      if (!r.ok || !j.recap) return set({ kind: "failed", why: j.error || `the relay said ${r.status}` });
      set({ kind: "done", text: j.recap, model: j.model || "" });
    } catch {
      set({ kind: "failed", why: "the relay didn't answer" });
    }
  };
  if (s.kind === "done")
    return (
      <p className="recap">
        {s.text} <span className="dim" title={s.model}>· written by a small model from the numbers above</span>
      </p>
    );
  return (
    <p className="recap">
      <button className="chip" onClick={ask} disabled={s.kind === "asking"}>
        {s.kind === "asking" ? "writing…" : "recap it"}
      </button>{" "}
      {s.kind === "failed" ? <span className="pink">{s.why}</span> : <span className="dim">a few sentences from these numbers, by a small model</span>}
    </p>
  );
}
