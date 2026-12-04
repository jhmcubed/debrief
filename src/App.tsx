import { useCallback, useEffect, useState } from "react";
import { cached, readFight, refKey, type Read } from "./read";
import { readRoute, writeRoute, type FightRef, type Route } from "./url";
import { Boss } from "./views/Boss";
import { Compare } from "./views/Compare";
import { Home } from "./views/Home";
import { Study } from "./views/Study";
import { Trip } from "./views/Trip";

type Loading =
  | { state: "idle"; key: string }
  | { state: "loading"; key: string; read: number; total: number | null }
  | ({ state: "ready" } & Read)
  | { state: "error"; key: string; message: string };

const ready = (r: Read): Loading => ({ state: "ready", ...r });

/** A fight from the address, read once (keyed on the fight alone: the playhead and the view moving mustn't fetch it again). */
function useFight(ref: FightRef | null): Loading {
  const key = refKey(ref);
  const [loading, setLoading] = useState<Loading>({ state: "idle", key: "" });
  useEffect(() => {
    if (!ref) return setLoading({ state: "idle", key });
    const had = cached(key);
    if (had) return setLoading(ready(had));
    const ctl = new AbortController();
    setLoading({ state: "loading", key, read: 0, total: null });
    readFight(ref, { signal: ctl.signal, onProgress: (p) => setLoading({ state: "loading", key, read: p.read, total: p.total }) })
      .then((r) => setLoading(ready(r)))
      .catch((e) => {
        if (!ctl.signal.aborted) setLoading({ state: "error", key, message: e instanceof Error ? e.message : String(e) });
      });
    return () => ctl.abort();
  }, [key]);
  if (loading.key === key) return loading;
  // (the fight changed and the effect hasn't run yet: what's known of the new one)
  const had = cached(key);
  return had ? ready(had) : key ? { state: "loading", key, read: 0, total: null } : { state: "idle", key };
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => readRoute(location.search));
  const key = refKey(route.fight);
  // (a trip's own recordings are read by its view, together: the one it was opened at isn't read alone first)
  const one = useFight(route.trip ? null : route.fight);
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

  const nothing: Route = { fight: null, vs: null, page: route.boss != null ? null : route.page, boss: null, t: null, zoom: null, three: false };
  const bossRoute = (boss: string, page: string | null = null): Route => ({ ...nothing, boss, page });
  // (a single fight opens with its 3D view, as an address without 3d=0 does; a compare has none)
  const fightRoute = (fight: FightRef, vs: FightRef | null = null, t: number | null = null): Route => ({ ...nothing, fight, vs, t, three: !vs });
  const tripRoute = (fight: FightRef, t: number | null = null): Route => ({ ...nothing, fight, t, three: false, trip: true });
  const onCompare = useCallback((vs: FightRef) => go({ ...readRoute(location.search), vs, t: null, zoom: null, three: false }), [go]);

  const title = route.trip ? "a trip" : one.state === "ready" ? (route.vs && other.state === "ready" ? `${one.study.name}, A against B` : one.study.name) : null;
  useEffect(() => {
    document.title = title ? `${title} · debrief` : route.boss != null && !route.fight ? `${route.boss.replace(/(^|\s)\S/g, (c) => c.toUpperCase()) || "every boss"} · debrief` : "debrief";
  }, [title, route.boss, route.fight]);

  // (what's still being read: the fight, and the one it's compared with)
  const pending = route.trip ? [] : [one, ...(route.vs ? [other] : [])];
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
      {!route.fight && route.boss != null ? (
        <Boss
          key={route.boss}
          boss={route.boss}
          page={route.page}
          openBoss={(boss, page) => go(bossRoute(boss, page ?? null), page == null)}
          open={(r) => go(fightRoute(r))}
          compare={(a, b) => go(fightRoute(a, b))}
        />
      ) : !route.fight ? (
        <Home
          page={route.page}
          open={(channel, id) => go(fightRoute({ channel, id }))}
          compare={(a, b) => go(fightRoute(a, b))}
          openBoss={(boss, page) => go(bossRoute(boss, page))}
          choosePage={(page) => go({ ...nothing, page })}
        />
      ) : route.trip ? (
        <Trip
          key={key}
          channel={route.fight.channel}
          id={route.fight.id}
          t={route.t}
          open={(r, t) => go(fightRoute(r, null, t ?? null))}
          compare={(a, b) => go(fightRoute(a, b))}
          alone={() => go(fightRoute(route.fight!, null, route.t))}
          onBoss={(boss) => go(bossRoute(boss, route.fight!.channel))}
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
          onBoss={(boss) => go(bossRoute(boss, route.fight!.channel))}
          onTrip={(r) => go(r ? fightRoute(r) : tripRoute(route.fight!, route.t))}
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
