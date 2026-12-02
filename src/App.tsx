import { useCallback, useEffect, useState } from "react";
import { study, type Study as StudyData } from "./analysis/study";
import { bundledUrl, demoOf } from "./demos";
import { LoadError, loadFight } from "./recording/load";
import { recordingUrl } from "./relay";
import { readRoute, writeRoute, type FightRef, type Route } from "./url";
import { Compare } from "./views/Compare";
import { Home } from "./views/Home";
import { Study } from "./views/Study";

type Loading =
  | { state: "idle"; key: string }
  | { state: "loading"; key: string; read: number; total: number | null }
  | { state: "ready"; key: string; study: StudyData; ms: number; source: string; relayHasIt: boolean }
  | { state: "error"; key: string; message: string };
type Ready = Extract<Loading, { state: "ready" }>;

const refKey = (r: FightRef | null) => (r ? `${r.channel}/${r.id}` : "");

// The last few fights read, so going between a study and a compare (or swapping A and B) doesn't fetch them again.
const READ = new Map<string, Ready>();
const KEEP = 4;
function remember(r: Ready) {
  READ.delete(r.key);
  READ.set(r.key, r);
  while (READ.size > KEEP) READ.delete(READ.keys().next().value!);
}

/**
 * A fight: fetched and read in the worker. A demo the relay doesn't have for everyone comes from the site's own copy.
 * (Keyed on the fight alone: the playhead and the view moving mustn't fetch it again.)
 */
function useFight(ref: FightRef | null): Loading {
  const key = refKey(ref);
  const [loading, setLoading] = useState<Loading>({ state: "idle", key: "" });
  useEffect(() => {
    if (!ref) return setLoading({ state: "idle", key });
    const had = READ.get(key);
    if (had) return setLoading(had);
    const { channel, id } = ref;
    const ctl = new AbortController();
    setLoading({ state: "loading", key, read: 0, total: null });
    const progress = (p: { read: number; total: number | null }) => setLoading({ state: "loading", key, read: p.read, total: p.total });
    const demo = demoOf(channel, id);
    const read = (url: string, source: string, relayHasIt: boolean) =>
      loadFight(url, progress, ctl.signal).then(({ fight, ms }) => {
        const r: Ready = { state: "ready", key, study: study(fight), ms, source, relayHasIt };
        remember(r);
        setLoading(r);
      });
    read(recordingUrl(channel, id), "the relay", true)
      .catch((e) => {
        if (ctl.signal.aborted) return;
        if (demo?.bundled && e instanceof LoadError) return read(bundledUrl(demo), "this site's copy", false);
        throw e;
      })
      .catch((e) => {
        if (!ctl.signal.aborted) setLoading({ state: "error", key, message: e instanceof Error ? e.message : String(e) });
      });
    return () => ctl.abort();
  }, [key]);
  if (loading.key === key) return loading;
  // (the fight changed and the effect hasn't run yet: what's known of the new one)
  return READ.get(key) ?? (key ? { state: "loading", key, read: 0, total: null } : { state: "idle", key });
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => readRoute(location.search));
  const key = refKey(route.fight);
  const one = useFight(route.fight);
  const other = useFight(route.vs);

  useEffect(() => {
    const onPop = () => setRoute(readRoute(location.search));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = useCallback((next: Route, scroll = true) => {
    history.pushState(null, "", writeRoute(next) || location.pathname);
    setRoute(next);
    if (scroll) window.scrollTo(0, 0);
  }, []);

  const onMove = useCallback((t: number, zoom: [number, number]) => {
    setRoute((r) => {
      const next = { ...r, t, zoom };
      history.replaceState(null, "", writeRoute(next));
      return next;
    });
  }, []);

  const onThree = useCallback((three: boolean) => {
    setRoute((r) => {
      const next = { ...r, three };
      history.replaceState(null, "", writeRoute(next));
      return next;
    });
  }, []);

  const nothing: Route = { fight: null, vs: null, page: route.page, t: null, zoom: null, three: false };
  const fightRoute = (fight: FightRef, vs: FightRef | null = null, t: number | null = null): Route => ({ ...nothing, fight, vs, t });
  const onCompare = useCallback((vs: FightRef) => go({ ...readRoute(location.search), vs, t: null, zoom: null, three: false }), [go]);

  const title = one.state === "ready" ? (route.vs && other.state === "ready" ? `${one.study.name}, A against B` : one.study.name) : null;
  useEffect(() => {
    document.title = title ? `${title} · debrief` : "debrief";
  }, [title]);

  // (what's still being read: the fight, and the one it's compared with)
  const pending = [one, ...(route.vs ? [other] : [])];
  const failed = pending.find((x) => x.state === "error");
  const reading = pending.filter((x) => x.state === "loading" || x.state === "idle") as Extract<Loading, { state: "loading" | "idle" }>[];

  return (
    <div className="page">
      <header className="top">
        <h1>
          <button className="home-link" onClick={() => go(nothing)}>
            debrief <span className="star">✼</span>
          </button>
        </h1>
        <p className="lede">a recorded boss fight from outside.wiki, tick by tick: where the time went.</p>
      </header>
      {!route.fight ? (
        <Home
          page={route.page}
          open={(channel, id) => go(fightRoute({ channel, id }))}
          compare={(a, b) => go(fightRoute(a, b))}
          choosePage={(page) => go({ ...nothing, page })}
        />
      ) : failed && failed.state === "error" ? (
        <div className="panel">
          <p className="error">
            {failed === other ? "the fight to compare with" : "this fight"} couldn't be read: {failed.message}.
          </p>
          <p className="note">It may have been taken down, made private, or trimmed from its page (fights go after 30 days unless kept).</p>
          {failed === other ? (
            <button className="chip" onClick={() => go(fightRoute(route.fight!))}>
              study this fight alone
            </button>
          ) : null}
        </div>
      ) : reading.length ? (
        <div className="panel loading" role="status">
          reading the recording{pending.length > 1 ? "s" : ""}…{" "}
          <span className="dim">
            {reading
              .map((x) => (x.state === "loading" ? `${Math.round(x.read / 1024)} KB${x.total ? ` of ${Math.round(x.total / 1024)} KB` : ""}` : "0 KB"))
              .join(", ")}
          </span>
        </div>
      ) : one.state === "ready" && route.vs && other.state === "ready" ? (
        <Compare
          key={`${key}|${refKey(route.vs)}`}
          a={one.study}
          b={other.study}
          refA={route.fight}
          refB={route.vs}
          t={route.t}
          zoom={route.zoom}
          onMove={onMove}
          onSwap={(t) => go(fightRoute(route.vs!, route.fight, t), false)}
          onStop={() => go(fightRoute(route.fight!, null, route.t), false)}
        />
      ) : one.state === "ready" ? (
        <Study
          key={key}
          study={one.study}
          channel={route.fight.channel}
          id={route.fight.id}
          t={route.t}
          zoom={route.zoom}
          onMove={onMove}
          three={route.three}
          onThree={onThree}
          relayHasIt={one.relayHasIt}
          source={one.source}
          loadMs={one.ms}
          onCompare={onCompare}
        />
      ) : null}
      <footer className="foot dim">
        Debrief reads public fights from <a href="https://outside.wiki">outside.wiki</a>, recorded by the{" "}
        <a href="https://github.com/jhmcubed/outside-plugin">Outside plugin</a> for RuneLite. Attack names from{" "}
        <a href="https://blert.io">Blert</a>'s definitions (MIT). <a href="https://github.com/jhmcubed/debrief">Source</a>. Created using intellectual
        property belonging to Jagex Limited under the terms of Jagex's Fan Content Policy. Not endorsed by or affiliated with Jagex.
      </footer>
    </div>
  );
}
