import { createTimeline } from "../src/timeline/store";
import { niceStep } from "../src/timeline/Timeline";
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

describe("the timeline's store", () => {
  it("keeps the playhead inside the fight", () => {
    const tl = createTimeline(100);
    tl.seek(-5);
    expect(tl.get().t).toBe(0);
    tl.seek(500);
    expect(tl.get().t).toBe(100);
  });

  it("zooms around a point, which stays where it was on screen", () => {
    const tl = createTimeline(100);
    tl.zoom(0.5, 25);
    const { from, to } = tl.get();
    expect(to - from).toBe(50);
    // 25 was a quarter of the way across, and still is
    expect((25 - from) / (to - from)).toBeCloseTo(0.25);
  });

  it("won't zoom in past eight ticks, or out past the fight, or pan off either end", () => {
    const tl = createTimeline(100);
    for (let i = 0; i < 20; i++) tl.zoom(0.5);
    expect(tl.get().to - tl.get().from).toBe(8);
    tl.pan(-1000);
    expect(tl.get().from).toBe(0);
    tl.pan(1000);
    expect(tl.get().to).toBe(100);
    tl.zoom(100);
    expect([tl.get().from, tl.get().to]).toEqual([0, 100]);
  });

  it("starts where the address says, fitted to the fight", () => {
    const tl = createTimeline(100, { t: 60, from: 90, to: 140 });
    expect(tl.get()).toMatchObject({ t: 60, from: 50, to: 100 });
  });

  it("reveals a tick out of view, keeping the zoom", () => {
    const tl = createTimeline(200, { from: 0, to: 40 });
    tl.reveal(30);
    expect(tl.get().from).toBe(0);
    tl.reveal(150);
    expect(tl.get()).toMatchObject({ from: 130, to: 170 });
  });

  it("tells its subscribers, and stops when disposed", () => {
    const tl = createTimeline(100);
    const fn = vi.fn();
    tl.subscribe(fn);
    tl.seek(10);
    tl.set({ hover: 4 });
    expect(fn).toHaveBeenCalledTimes(2);
    tl.dispose();
    tl.seek(20);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("plays at its rate, turns the page as the playhead passes the view, and stops at the end", () => {
    let now = 0;
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const step = (ms: number) => {
      now += ms;
      frames.shift()?.(now);
    };
    const tl = createTimeline(100, { from: 0, to: 20, rate: 2 });
    tl.play();
    step(0);
    step(600); // two ticks at 2×
    expect(tl.get().t).toBeCloseTo(2);
    for (let i = 0; i < 9; i++) step(600);
    // at 20 the playhead passed the view's edge: the view moved on with it
    expect(tl.get().t).toBeCloseTo(20);
    expect(tl.get().from).toBeGreaterThan(0);
    for (let i = 0; i < 60 && tl.get().playing; i++) step(600);
    expect(tl.get()).toMatchObject({ t: 100, playing: false });
    // played again from the end, it starts over
    tl.play();
    expect(tl.get().t).toBe(0);
    tl.pause();
    vi.unstubAllGlobals();
  });
});

describe("the ruler", () => {
  it("steps by round numbers", () => {
    expect(niceStep(0.3)).toBe(1);
    expect(niceStep(3)).toBe(5);
    expect(niceStep(40)).toBe(50);
    expect(niceStep(1e9)).toBe(10000);
  });
});
