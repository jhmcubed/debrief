import { fightRef, readRoute, writeRoute } from "../src/url";

describe("the address", () => {
  it("round-trips a fight, its tick, its view and the 3D view", () => {
    const r = { fight: { channel: "sburb", id: "m1jV6hHBoE1b-RtMsZt66g" }, vs: null, page: null, boss: null, t: 42, zoom: [30, 80] as [number, number], three: true };
    const s = writeRoute(r);
    // (the 3D view is open unless the address closes it)
    expect(s).toBe("?f=sburb/m1jV6hHBoE1b-RtMsZt66g&t=42&z=30-80");
    expect(readRoute(s)).toEqual(r);
    expect(readRoute("?f=sburb/abc").three).toBe(true);
    expect(readRoute("?f=sburb/abc&3d=1").three).toBe(true);
    expect(writeRoute({ ...r, three: false })).toBe("?f=sburb/m1jV6hHBoE1b-RtMsZt66g&t=42&z=30-80&3d=0");
    expect(readRoute("?f=sburb/abc&3d=0").three).toBe(false);
    expect(readRoute("?p=sburb&3d=1").three).toBe(false);
  });

  it("lists a page's fights without a fight open", () => {
    expect(writeRoute({ fight: null, vs: null, page: "sburb", boss: null, t: 5, zoom: null, three: false })).toBe("?p=sburb");
    expect(readRoute("?p=sburb")).toEqual({ fight: null, vs: null, page: "sburb", boss: null, t: null, zoom: null, three: false });
    expect(writeRoute({ fight: null, vs: null, page: null, boss: null, t: null, zoom: null, three: false })).toBe("");
  });

  it("ignores what it can't read", () => {
    expect(readRoute("?f=../../etc&t=-3&z=90-10&p=a b")).toEqual({ fight: null, vs: null, page: null, boss: null, t: null, zoom: null, three: false });
    expect(readRoute("?f=sburb/abc&t=1e3").t).toBe(null);
  });

  it("holds a second fight against the first, without the 3D view", () => {
    const r = { fight: { channel: "sburb", id: "slow" }, vs: { channel: "someone", id: "quick" }, page: null, boss: null, t: 12, zoom: null, three: false };
    const s = writeRoute(r);
    expect(s).toBe("?f=sburb/slow&vs=someone/quick&t=12");
    expect(readRoute(s)).toEqual(r);
    // (no 3D view in a compare; no compare without a fight, or with itself)
    expect(writeRoute({ ...r, three: true })).toBe(s);
    expect(readRoute("?vs=sburb/quick").vs).toBe(null);
    expect(readRoute("?f=sburb/a&vs=sburb/a").vs).toBe(null);
    // (and that's the fight alone, with its 3D view)
    expect(readRoute("?f=sburb/a&vs=sburb/a").three).toBe(true);
  });

  it("opens a boss across every page, a page's kills of it, or every boss", () => {
    const r = { fight: null, vs: null, page: "sburb", boss: "nex", t: null, zoom: null, three: false };
    expect(writeRoute(r)).toBe("?b=nex&p=sburb");
    expect(readRoute("?b=nex&p=sburb")).toEqual(r);
    expect(readRoute("?b=Fractured+Archive").boss).toBe("fractured archive");
    expect(writeRoute({ ...r, boss: "kree'arra", page: null })).toBe("?b=kree'arra");
    expect(readRoute("?b=").boss).toBe("");
    expect(writeRoute({ ...r, boss: "", page: null })).toBe("?b=");
    // (a fight open wins; nothing odd gets through)
    expect(readRoute("?f=sburb/abc&b=nex").boss).toBe(null);
    expect(readRoute("?b=<script>").boss).toBe(null);
  });

  it("reads a fight however it's pasted", () => {
    const want = { channel: "sburb", id: "m1jV6hHBoE1b-RtMsZt66g" };
    expect(fightRef("https://outside.wiki/sburb/fight/m1jV6hHBoE1b-RtMsZt66g?t=40")).toEqual(want);
    expect(fightRef(" https://debrief.outside.wiki/?f=sburb/m1jV6hHBoE1b-RtMsZt66g&t=3 ")).toEqual(want);
    expect(fightRef("https://debrief.outside.wiki/?f=sburb%2Fm1jV6hHBoE1b-RtMsZt66g")).toEqual(want);
    expect(fightRef("sburb/m1jV6hHBoE1b-RtMsZt66g")).toEqual(want);
    expect(fightRef("Nex")).toBe(null);
    expect(fightRef("https://outside.wiki/sburb")).toBe(null);
  });
});
