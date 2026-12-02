/**
 * Every view's state in the address, so any view is a link: ?f=<channel>/<id> opens a fight, &t= the tick, &z= the
 * stretch in view ("80-160"), &3d=1 with the 3D view open. Without f it's the front page; ?p=<channel> lists a page's
 * fights.
 */
export interface Route {
  /** the fight open, as channel and id */
  fight: { channel: string; id: string } | null;
  /** a page whose fights are listed */
  page: string | null;
  t: number | null;
  zoom: [number, number] | null;
  /** the 3D view open */
  three: boolean;
}

export function readRoute(search: string): Route {
  const q = new URLSearchParams(search);
  const f = q.get("f");
  let fight: Route["fight"] = null;
  if (f && /^[\w.-]+\/[\w-]+$/.test(f)) {
    const [channel, id] = f.split("/");
    fight = { channel, id };
  }
  const t = q.get("t");
  const z = q.get("z");
  let zoom: Route["zoom"] = null;
  if (z && /^\d+(\.\d+)?-\d+(\.\d+)?$/.test(z)) {
    const [a, b] = z.split("-").map(Number);
    if (b > a) zoom = [a, b];
  }
  const page = q.get("p");
  return {
    fight,
    page: page && /^[\w.-]+$/.test(page) ? page : null,
    t: t && /^\d+$/.test(t) ? Number(t) : null,
    zoom,
    three: !!fight && q.get("3d") === "1",
  };
}

export function writeRoute(r: Route): string {
  const q = new URLSearchParams();
  if (r.fight) q.set("f", `${r.fight.channel}/${r.fight.id}`);
  else if (r.page) q.set("p", r.page);
  if (r.fight && r.t != null) q.set("t", String(Math.floor(r.t)));
  if (r.fight && r.zoom) q.set("z", `${Math.round(r.zoom[0])}-${Math.round(r.zoom[1])}`);
  if (r.fight && r.three) q.set("3d", "1");
  const s = q.toString().replace(/%2F/g, "/");
  return s ? "?" + s : "";
}
