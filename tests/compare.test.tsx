import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../src/App";
import { align } from "../src/analysis/align";
import { study, type Study as StudyData } from "../src/analysis/study";
import type { Lane, LaneView } from "@jhmcubed/timeline/lanes";
import { warpLane } from "@jhmcubed/timeline/warp";
import { Compare } from "../src/views/Compare";
import { Study } from "../src/views/Study";
import { fixture } from "./fixtures";

const QUICK = "m1jV6hHBoE1b-RtMsZt66g";
const SLOW = "uBiIMn2U-balKiow4qAnmw";
const NEX = ["smoke", "Fumus", "shadow", "Umbra", "blood", "Cruor", "ice", "Glacies", "Zaros"];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

const span = (x: [number, number]) => x[1] - x[0];

describe("a boss's phases", () => {
  it("are read from what Nex shouts, in both kills", async () => {
    for (const name of ["nexFast", "nexSlow"] as const) {
      const s = study(await fixture(name));
      expect(s.phases.map((p) => p.name)).toEqual(NEX);
      // each from its line to the tick before the next, the last to the kill
      for (let i = 1; i < s.phases.length; i++) expect(s.phases[i].from).toBe(s.phases[i - 1].to + 1);
      expect(s.phases[s.phases.length - 1].to).toBe(s.kill!.t);
    }
  });

  it("aren't guessed for a boss whose lines aren't known", async () => {
    expect(study(await fixture("madAngel")).phases).toEqual([]);
  });
});

describe("lining two kills up", () => {
  it("anchors the quick Nex on the slow one phase by phase, and the stretches add up to the difference", async () => {
    const quick = study(await fixture("nexFast")),
      slow = study(await fixture("nexSlow"));
    const al = align(quick, slow);
    expect(al.by).toBe("phases");
    expect(al.anchors.map((x) => x.key)).toEqual(["start", ...NEX.slice(1).map((n) => `phase:${n}#1`), "end"]);
    expect(al.stretches.map((x) => x.name)).toEqual(NEX);
    expect(al.stretches.map((x) => span(x.a))).toEqual([4, 7, 8, 10, 9, 11, 9, 14, 26]);
    expect(al.stretches.map((x) => span(x.b))).toEqual([21, 16, 29, 18, 54, 15, 20, 17, 49]);
    // 0:58.80 against 2:23.40: 141 ticks
    const d = al.stretches.reduce((n, x) => n + span(x.a) - span(x.b), 0);
    expect(d).toBe(-141);
    expect(Math.round((quick.kill!.sec - slow.kill!.sec) / 0.6)).toBe(d);
    // each anchor maps to its partner, and a tick there and back is itself
    for (const x of al.anchors) {
      expect(al.toB(x.a)).toBeCloseTo(x.b);
      expect(al.toA(x.b)).toBeCloseTo(x.a);
    }
    for (let t = -5; t < quick.fight.ticks + 5; t += 0.5) expect(al.toA(al.toB(t))).toBeCloseTo(t);
    // and time only goes forward
    for (let t = 0; t < quick.fight.ticks; t++) expect(al.toB(t + 1)).toBeGreaterThan(al.toB(t));
  });

  it("drops an anchor that would fold time back, and is a tick a tick beyond the anchors", () => {
    const fake = (phases: [string, number][], killT: number) =>
      ({
        start: 0,
        phases: phases.map(([name, from], i) => ({ name, from, to: (phases[i + 1]?.[1] ?? killT + 1) - 1, said: true })),
        attacks: [],
        times: { kills: [], splits: [] },
        kill: { t: killT },
        main: null,
      }) as unknown as StudyData;
    // b reached "y" before "x": one of the two can't be an anchor
    const a = fake([["x", 10], ["y", 20]], 40);
    const b = fake([["y", 12], ["x", 30]], 80);
    const al = align(a, b);
    expect(al.anchors.map((x) => x.key)).toEqual(["start", "phase:x#1", "end"]);
    expect(al.toB(5)).toBeCloseTo(15);
    expect(al.toB(45)).toBeCloseTo(85);
    expect(al.toB(-3)).toBeCloseTo(-3);
    // nothing shared: a tick is a tick
    const none = align({ ...a, start: null, kill: null } as StudyData, { ...b, start: null, kill: null, phases: [] } as StudyData);
    expect(none.by).toBe("nothing");
    expect(none.toB(17)).toBe(17);
  });
});

describe("a lane on another clock", () => {
  it("draws each of its units where the timeline's clock puts it, and describes through it", () => {
    const seen: { from: number; to: number; xs: number[] }[] = [];
    const lane: Lane = {
      id: "x",
      label: "x",
      height: 10,
      draw: (_ctx, v) => seen.push({ from: v.from, to: v.to, xs: [0, 1, 2, 4].map((u) => v.x(u)) }),
      describe: (t) => `own ${t}`,
    };
    // the lane's own clock runs twice as fast as the timeline's
    const w = warpLane(lane, { toOwn: (t) => t * 2, toShown: (t) => t / 2 }, { id: "b-x", label: "B x" });
    expect([w.id, w.label]).toEqual(["b-x", "B x"]);
    const view: LaneView = { from: 0, to: 10, w: 100, h: 10, dpr: 1, x: (t) => t * 10, upp: 0.1 };
    w.draw({} as CanvasRenderingContext2D, view);
    expect(seen[0]).toEqual({ from: 0, to: 20, xs: [0, 5, 10, 20] });
    expect(w.describe!(3)).toBe("own 6");
  });
});

describe("the compare view", () => {
  it("says which was quicker and where, stretch by stretch, and B's tick follows the lining up", async () => {
    const slow = study(await fixture("nexSlow")),
      quick = study(await fixture("nexFast"));
    const al = align(slow, quick);
    const onSwap = vi.fn(),
      onStop = vi.fn();
    render(<Compare a={slow} b={quick} refA={{ channel: "sburb", id: SLOW }} refB={{ channel: "sburb", id: QUICK }} onSwap={onSwap} onStop={onStop} />);

    const head = screen.getByRole("region", { name: "the two fights" });
    expect(head).toHaveTextContent("A was 1:24.60 slower");
    expect(head).toHaveTextContent("the most of it in blood, +27.0 s");

    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row");
    // a head, nine phases, the whole of it
    expect(rows).toHaveLength(11);
    expect(within(rows[5]).getAllByRole("cell").map((c) => c.textContent)).toEqual(["32.4", "5.4", "+27.0", "+60.0"]);
    expect(within(rows[10]).getAllByRole("cell").map((c) => c.textContent)).toEqual(["143.4", "58.8", "+84.6", ""]);

    // a phase's row takes the playhead to it; B's panel shows the quick kill's tick for the same moment
    fireEvent.click(within(table).getByRole("button", { name: "blood" }));
    const blood = al.stretches[4];
    expect(screen.getByRole("region", { name: "A at this tick" })).toHaveTextContent(`at tick ${blood.a[0]}`);
    expect(screen.getByRole("region", { name: "B at this tick" })).toHaveTextContent(`at tick ${blood.b[0]}`);
    expect(rows[5]).toHaveClass("now");

    act(() => void fireEvent.keyDown(window, { key: "ArrowRight", shiftKey: true }));
    const t = blood.a[0] + 10;
    expect(screen.getByRole("region", { name: "B at this tick" })).toHaveTextContent(`at tick ${Math.floor(al.toB(t))}`);

    // B's lanes are drawn on A's clock, in pairs
    expect(screen.getByText("B attacks")).toBeInTheDocument();
    expect(screen.getByText("A lost ticks")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "swap A and B" }));
    expect(onSwap).toHaveBeenCalledWith(Math.floor(al.toB(t)));
    fireEvent.click(screen.getByRole("button", { name: "study A alone" }));
    expect(onStop).toHaveBeenCalled();
  });
});

describe("picking a kill to compare with", () => {
  it("lists the page's kills of the same boss and the site's own, fastest first, or takes an address", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json({
          fights: [
            { id: "older", foe: "Nex", label: "Nex", at: 1764000000000, ticks: 300, died: false, taken: 0, dealt: 0, size: 1, public: true, times: [{ boss: "Nex", time: "1:40.20", t: 290 }] },
            { id: SLOW, foe: "Nex", label: "Nex", at: 1764547200000, ticks: 260, died: false, taken: 0, dealt: 0, size: 1, public: true, times: [{ boss: "Nex", time: "2:23.40", t: 240 }] },
            { id: "angel", foe: "Mad Angel", label: "Mad Angel", at: 1764547200000, ticks: 140, died: false, taken: 0, dealt: 0, size: 1, public: true, times: [{ boss: "Mad Angel", time: "1:19.20", t: 132 }] },
          ],
          history: [
            { key: "Nex", boss: "Nex", at: 1763000000000, t: 81, time: "0:52.20", best: true, id: "first-best" },
            { key: "Nex", boss: "Nex", at: 1763500000000, t: 81, time: "0:48.60", best: true, id: "best" },
            { key: "Nex", boss: "Nex", at: 1764000000000, t: 290, time: "1:40.20", id: "older" },
            { key: "Mad Angel", boss: "Mad Angel", at: 1764000000000, t: 70, time: "0:42.00", best: true, id: "angel-best" },
          ],
        }),
      ),
    );
    const s = study(await fixture("nexSlow"));
    const onCompare = vi.fn();
    render(<Study study={s} channel="sburb" id={SLOW} onCompare={onCompare} />);
    fireEvent.click(screen.getByRole("button", { name: "compare with…" }));
    const pick = screen.getByRole("region", { name: "compare with another kill" });
    await within(pick).findByText("1:40.20");
    // the quick demo (the relay doesn't list it), then the older kill; not this one, not Mad Angel
    const times = within(pick).getAllByRole("row").map((r) => within(r).getAllByRole("cell")[1].textContent);
    expect(times).toEqual(["0:58.80", "1:40.20"]);
    expect(within(pick).getAllByRole("row")[0]).toHaveTextContent("fastest · a demo");

    // the page's best Nex, one click
    fireEvent.click(within(pick).getByRole("button", { name: "with the best, 0:48.60" }));
    expect(onCompare).toHaveBeenLastCalledWith({ channel: "sburb", id: "best" });

    fireEvent.click(within(pick).getByRole("button", { name: "Nex, a quick kill" }));
    expect(onCompare).toHaveBeenLastCalledWith({ channel: "sburb", id: QUICK });

    const field = within(pick).getByRole("textbox");
    fireEvent.change(field, { target: { value: `https://outside.wiki/sburb/fight/${SLOW}` } });
    fireEvent.click(within(pick).getByRole("button", { name: "compare" }));
    expect(within(pick).getByText(/isn't another fight's address/)).toBeInTheDocument();
    fireEvent.change(field, { target: { value: "https://outside.wiki/someone/fight/abc123" } });
    fireEvent.click(within(pick).getByRole("button", { name: "compare" }));
    expect(onCompare).toHaveBeenLastCalledWith({ channel: "someone", id: "abc123" });
  });
});

describe("the app, comparing", () => {
  it("reads both fights from the address, from the site's own copies when the relay has let them go", async () => {
    const copies = Object.fromEntries([QUICK, SLOW].map((id) => [id, readFileSync(resolve(`public/demo/sburb-${id}.jsonl.gz`))]));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        for (const [id, bytes] of Object.entries(copies))
          if (url.includes(`demo/sburb-${id}`)) return new Response(new Uint8Array(bytes), { headers: { "content-type": "application/gzip" } });
        return new Response("no such fight", { status: 404 });
      }),
    );
    history.replaceState(null, "", `/?f=sburb/${SLOW}&vs=sburb/${QUICK}&t=100`);
    render(<App />);
    const head = () => screen.getByRole("region", { name: "the two fights" });
    expect(await screen.findByRole("region", { name: "the two fights" })).toHaveTextContent("A was 1:24.60 slower");
    expect(screen.getByRole("region", { name: "A at this tick" })).toHaveTextContent("at tick 100");

    // swapping keeps the moment, and doesn't read either again
    const calls = (fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "swap A and B" }));
    expect(head()).toHaveTextContent("A was 1:24.60 faster");
    expect(location.search).toMatch(new RegExp(`^\\?f=sburb/${QUICK}&vs=sburb/${SLOW}&t=\\d+$`));
    expect((fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(calls);

    fireEvent.click(screen.getByRole("button", { name: "study A alone" }));
    expect(await screen.findByRole("region", { name: "the fight in numbers" })).toBeInTheDocument();
    expect(location.search).not.toContain("vs=");
  });
});
