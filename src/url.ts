/**
 * Every view's state in the address, so any view is a link: ?f=<channel>/<id> opens a fight, &vs=<channel>/<id> holds
 * another against it, &t= the tick, &z= the stretch in view ("80-160"), &3d=0 with the 3D view closed (it's open
 * otherwise), &trip=1 the whole trip the fight is part of (its kills side by side; t then the fight's own tick). Without
 * f it's the front page; ?p=<channel> lists a page's fights; ?b=<boss> is one boss across every
 * page (with p, that page's kills read together), and ?b= alone every boss.
 */
export interface FightRef {
  channel: string;
  id: string;
}

export interface Route {
  /** the fight open, as channel and id */
  fight: FightRef | null;
  /** the fight it's compared with */
  vs: FightRef | null;
  /** a page whose fights are listed (or, with a boss, whose kills are read) */
  page: string | null;
  /** a boss across every page, by its key ("" for every boss) */
  boss: string | null;
  t: number | null;
  zoom: [number, number] | null;
  /** the 3D view open: a single fight's is, unless the address says 3d=0 */
  three: boolean;
  /** the whole trip the fight is part of, rather than the fight alone (never with vs) */
  trip?: boolean;
}

const REF = /^([\w.-]+)\/([\w-]+)$/;
const refOf = (v: string | null): FightRef | null => {
  const m = v ? REF.exec(v) : null;
  return m ? { channel: m[1], id: m[2] } : null;
};
const sameRef = (a: FightRef | null, b: FightRef | null) => !!a && !!b && a.channel === b.channel && a.id === b.id;

/**
 * A fight named any way a person might paste one: its outside.wiki address, a Debrief link (its f), or channel/id.
 */
export function fightRef(text: string): FightRef | null {
  const s = text.trim();
  const wiki = /outside\.wiki\/([\w.-]+)\/fight\/([\w-]+)/.exec(s);
  if (wiki) return { channel: wiki[1], id: wiki[2] };
  const f = /[?&]f=([\w.-]+)(?:\/|%2F)([\w-]+)/i.exec(s);
  if (f) return { channel: f[1], id: f[2] };
  return refOf(s);
}

export function readRoute(search: string): Route {
  const q = new URLSearchParams(search);
  const fight = refOf(q.get("f"));
  const other = fight ? refOf(q.get("vs")) : null;
  // (a fight held against itself is just the fight)
  const vs = sameRef(fight, other) ? null : other;
  const t = q.get("t");
  const z = q.get("z");
  let zoom: Route["zoom"] = null;
  if (z && /^\d+(\.\d+)?-\d+(\.\d+)?$/.test(z)) {
    const [a, b] = z.split("-").map(Number);
    if (b > a) zoom = [a, b];
  }
  const page = q.get("p");
  const b = q.get("b");
  return {
    fight,
    vs,
    page: page && /^[\w.-]+$/.test(page) ? page : null,
    boss: !fight && b != null && /^[\w '().:,-]{0,60}$/.test(b) ? b.trim().toLowerCase() : null,
    t: t && /^\d+$/.test(t) ? Number(t) : null,
    zoom,
    three: !!fight && !vs && q.get("trip") !== "1" && q.get("3d") !== "0",
    // (only said when it's on, so a plain fight's route reads as it always has)
    ...(fight && !vs && q.get("trip") === "1" ? { trip: true } : {}),
  };
}

export function writeRoute(r: Route): string {
  const q = new URLSearchParams();
  if (r.fight) q.set("f", `${r.fight.channel}/${r.fight.id}`);
  else if (r.boss != null) {
    q.set("b", r.boss);
    if (r.page) q.set("p", r.page);
  } else if (r.page) q.set("p", r.page);
  if (r.fight && r.vs) q.set("vs", `${r.vs.channel}/${r.vs.id}`);
  else if (r.fight && r.trip) q.set("trip", "1");
  if (r.fight && r.t != null) q.set("t", String(Math.floor(r.t)));
  if (r.fight && r.zoom) q.set("z", `${Math.round(r.zoom[0])}-${Math.round(r.zoom[1])}`);
  if (r.fight && !r.vs && !r.trip && !r.three) q.set("3d", "0");
  // (?look=classic, the black look from before the outstation's, stays as the address changes: index.html reads it)
  if (typeof location !== "undefined" && /[?&]look=classic(&|$)/.test(location.search)) q.set("look", "classic");
  const s = q.toString().replace(/%2F/g, "/").replace(/%27/g, "'");
  return s ? "?" + s : "";
}
