import { useCallback, useEffect, useState } from "react";
import { study, type Study as StudyData } from "./analysis/study";
import { bundledUrl, demoOf } from "./demos";
import { LoadError, loadFight } from "./recording/load";
import { recordingUrl } from "./relay";
import { readRoute, writeRoute, type Route } from "./url";
import { Home } from "./views/Home";
import { Study } from "./views/Study";

type Loading =
  | { state: "idle" }
  | { state: "loading"; read: number; total: number | null }
  | { state: "ready"; study: StudyData; ms: number; source: string; relayHasIt: boolean }
  | { state: "error"; message: string };

export default function App() {
  const [route, setRoute] = useState<Route>(() => readRoute(location.search));
  const [loading, setLoading] = useState<Loading>({ state: "idle" });
  const key = route.fight ? `${route.fight.channel}/${route.fight.id}` : "";

  useEffect(() => {
    const onPop = () => setRoute(readRoute(location.search));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = useCallback((next: Route) => {
    history.pushState(null, "", writeRoute(next) || location.pathname);
    setRoute(next);
    window.scrollTo(0, 0);
  }, []);

  // A fight: fetched and read in the worker. A demo the relay doesn't have for everyone comes from the site's own copy.
  // (Keyed on the fight alone: the playhead and the view moving mustn't fetch it again.)
  useEffect(() => {
    if (!route.fight) {
      setLoading({ state: "idle" });
      return;
    }
    const { channel, id } = route.fight;
    const ctl = new AbortController();
    setLoading({ state: "loading", read: 0, total: null });
    const progress = (p: { read: number; total: number | null }) => setLoading({ state: "loading", read: p.read, total: p.total });
    const demo = demoOf(channel, id);
    const read = (url: string, source: string, relayHasIt: boolean) =>
      loadFight(url, progress, ctl.signal).then(({ fight, ms }) => {
        setLoading({ state: "ready", study: study(fight), ms, source, relayHasIt });
      });
    read(recordingUrl(channel, id), "the relay", true)
      .catch((e) => {
        if (ctl.signal.aborted) return;
        if (demo?.bundled && e instanceof LoadError) return read(bundledUrl(demo), "this site's copy", false);
        throw e;
      })
      .catch((e) => {
        if (!ctl.signal.aborted) setLoading({ state: "error", message: e instanceof Error ? e.message : String(e) });
      });
    return () => ctl.abort();
  }, [key]);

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

  useEffect(() => {
    document.title = loading.state === "ready" ? `${loading.study.name} · debrief` : "debrief";
  }, [loading]);

  return (
    <div className="page">
      <header className="top">
        <h1>
          <button className="home-link" onClick={() => go({ fight: null, page: route.page, t: null, zoom: null, three: false })}>
            debrief <span className="star">✼</span>
          </button>
        </h1>
        <p className="lede">a recorded boss fight from outside.wiki, tick by tick: where the time went.</p>
      </header>
      {!route.fight ? (
        <Home
          page={route.page}
          open={(channel, id) => go({ fight: { channel, id }, page: route.page, t: null, zoom: null, three: false })}
          choosePage={(page) => go({ fight: null, page, t: null, zoom: null, three: false })}
        />
      ) : loading.state === "loading" || loading.state === "idle" ? (
        <div className="panel loading" role="status">
          reading the recording…{" "}
          <span className="dim">
            {Math.round(loading.state === "loading" ? loading.read / 1024 : 0)} KB
            {loading.state === "loading" && loading.total ? ` of ${Math.round(loading.total / 1024)} KB` : ""}
          </span>
        </div>
      ) : loading.state === "error" ? (
        <div className="panel">
          <p className="error">this fight couldn't be read: {loading.message}.</p>
          <p className="note">It may have been taken down, made private, or trimmed from its page (fights go after 30 days unless kept).</p>
        </div>
      ) : (
        <Study
          key={key}
          study={loading.study}
          channel={route.fight.channel}
          id={route.fight.id}
          t={route.t}
          zoom={route.zoom}
          onMove={onMove}
          three={route.three}
          onThree={onThree}
          relayHasIt={loading.relayHasIt}
          source={loading.source}
          loadMs={loading.ms}
        />
      )}
      <footer className="foot dim">
        Debrief reads public fights from <a href="https://outside.wiki">outside.wiki</a>, recorded by the{" "}
        <a href="https://github.com/jhmcubed/outside-plugin">Outside plugin</a> for RuneLite. Attack names from{" "}
        <a href="https://blert.io">Blert</a>'s definitions (MIT). <a href="https://github.com/jhmcubed/debrief">Source</a>. Created using intellectual
        property belonging to Jagex Limited under the terms of Jagex's Fan Content Policy. Not endorsed by or affiliated with Jagex.
      </footer>
    </div>
  );
}
