import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import App from "../src/App";
import { across, animColors, board, bossKey, bosses, leaders, segments, trend, type SegmentAcross } from "../src/analysis/many";
import { study } from "../src/analysis/study";
import type { FightMeta, PageData, TimeEntry } from "../src/relay";
import { Boss } from "../src/views/Boss";
import { fixture } from "./fixtures";

const QUICK = "m1jV6hHBoE1b-RtMsZt66g";
const SLOW = "uBiIMn2U-balKiow4qAnmw";
const DAY = 86_400_000;

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

// (made-up pages: other players' real fights never go into this repository)
const fight = (id: string, label: string, o: Partial<FightMeta> = {}): FightMeta => ({
  id,
  foe: label,
  label,
  at: 1764547200000,
  ticks: 200,
  died: false,
  taken: 0,
  dealt: 0,
  size: 150_000,
  public: true,
  ...o,
});
const time = (boss: string, t: string, at: number, o: Partial<TimeEntry> = {}): TimeEntry => ({ key: bossKey(boss), boss, at, t: 0, time: t, ...o });

function pages(): PageData[] {
  return [
    {
      channel: "sburb",
      name: "sburb",
      fights: [fight(QUICK, "Nex", { size: 153_600 }), fight(SLOW, "Nex", { size: 190_000 }), fight("angel", "Mad Angel")],
      history: [
        time("Nex", "2:23.40", 3 * DAY, { id: SLOW, pb: "0:48.60" }),
        time("Nex", "0:58.80", 2 * DAY, { id: QUICK, pb: "0:48.60" }),
        time("Nex", "1:29.40", 1 * DAY, { id: "trimmed", pb: "0:48.60" }),
        time("Mad Angel", "1:19.20", 2 * DAY, { id: "angel", pb: "0:52.20" }),
      ],
    },
    {
      channel: "someone",
      name: "Someone",
      fights: [fight("theirs", "Nex"), fight("raid", "The Fractured Archive", { times: [{ boss: "Fractured Archive", time: "30:00.00", t: 3000 }] })],
      history: [time("Nex", "0:50.40", 4 * DAY, { id: "theirs" }), time("Nex", "1:05.00", 5 * DAY)],
    },
  ];
}

describe("one boss across many kills", () => {
  it("keys a boss the way the pages' histories do", () => {
    expect(bossKey("The Fractured Archive")).toBe(bossKey("Fractured Archive"));
    expect(bossKey("  Nex ")).toBe("nex");
  });

  it("boards every page's times of the boss, fastest first, saying which fights are still up", () => {
    const rows = board(pages(), "nex");
    expect(rows.map((r) => [r.name, r.time, r.open, r.best])).toEqual([
      ["Someone", "0:50.40", true, true],
      ["sburb", "0:58.80", true, true],
      ["Someone", "1:05.00", false, false],
      ["sburb", "1:29.40", false, false],
      ["sburb", "2:23.40", true, false],
    ]);
    expect(rows[3].id).toBe("trimmed");
    expect(rows[2].id).toBe(null);
    // a fight whose own times carry a kill the history doesn't
    expect(board(pages(), "fractured archive").map((r) => [r.name, r.time, r.id])).toEqual([["Someone", "30:00.00", "raid"]]);
  });

  it("lists every boss, the most recorded first", () => {
    expect(bosses(pages()).map((b) => [b.name, b.kills, b.fights, b.pages])).toEqual([
      ["Nex", 5, 3, 2],
      ["Mad Angel", 1, 1, 1],
      ["The Fractured Archive", 0, 1, 1],
    ]);
  });

  it("draws one page's trend oldest first, with the quickest so far and the game's PB", () => {
    const t = trend(board(pages(), "nex"), "sburb");
    expect(t.map((p) => [p.time, p.best, p.record, p.pb])).toEqual([
      ["1:29.40", 89.4, true, 48.6],
      ["0:58.80", 58.8, true, 48.6],
      ["2:23.40", 58.8, false, 48.6],
    ]);
  });

  it("reads kills together: each phase's length, what the boss did in it, and where the player stood", async () => {
    const quick = study(await fixture("nexFast")),
      slow = study(await fixture("nexSlow"));
    const a = across([
      { ref: { channel: "sburb", id: QUICK }, s: quick },
      { ref: { channel: "sburb", id: SLOW }, s: slow },
    ]);
    expect(a.kills.map((k) => k.time)).toEqual(["0:58.80", "2:23.40"]);
    expect(a.segments.map((g) => g.name)).toEqual(quick.phases.map((p) => p.name));
    const blood = a.segments.find((g) => g.name === "blood")!;
    const phase = (s: typeof quick) => s.phases.find((p) => p.name === "blood")!;
    expect(blood.kills.map((k) => k.ticks)).toEqual([phase(quick).to - phase(quick).from + 1, phase(slow).to - phase(slow).from + 1]);
    // every animation is Nex's, inside the phase, counted from its start
    for (const k of blood.kills) for (const an of k.anims) expect(an.dt).toBeGreaterThanOrEqual(0), expect(an.dt).toBeLessThan(k.ticks);
    expect(blood.kills[1].anims.length).toBeGreaterThan(blood.kills[0].anims.length);
    // the heatmap: every tick stood near the boss, from the timer to the kill, in both
    expect(a.heat.kills).toBe(2);
    const stood = a.heat.ticks.reduce((n, v) => n + v, 0);
    expect(stood).toBeGreaterThan(quick.length * 0.8);
    expect(stood).toBeLessThanOrEqual(quick.length + slow.length + 4);
    expect(a.heat.max).toBeGreaterThan(1);
  });

  it("colours each stretch's own leading animations, each keeping its colour wherever it leads", () => {
    // (made-up stretches: each kill a list of animation numbers)
    const seg = (name: string, ...kills: number[][]): SegmentAcross => ({ name, kills: kills.map((k, i) => ({ i, ticks: 50, anims: k.map((anim, dt) => ({ dt, anim })) })) });
    const segs = [
      seg("a", [1, 1, 1, 2, 9], [1, 1, 2, 2]),
      seg("b", [2, 2, 3, 3], [2, 2, 3, 3]),
      seg("c", [4, 4, 4, 5, 1, 6], [4, 4, 4, 5, 5, 1, 6]),
    ];
    const { overall, slot } = animColors(segs, 3);
    // once is noise; a tie goes to the commoner overall (1 over 6)
    expect(segs.map((g) => leaders(g, overall).map((l) => l.anim))).toEqual([[1, 2], [2, 3], [4, 5, 1]]);
    expect(Object.fromEntries(slot)).toEqual({ 1: 0, 2: 1, 4: 1, 3: 0, 5: 2 });
    // within a stretch its leaders never share a colour
    for (const g of segs) {
      const s = leaders(g, overall).map((l) => slot.get(l.anim));
      expect(new Set(s).size).toBe(s.length);
    }
  });

  it("is one stretch when there are no phases or rooms to split it", async () => {
    const s = study(await fixture("madAngel"));
    expect(segments(s)).toEqual([{ name: "the fight", from: Math.max(0, s.start!), to: s.length }]);
  });
});

/** The relay, from made-up pages, with sburb's two Nex recordings. */
function relay() {
  const ps = pages();
  const gz = (name: string) => readFileSync(resolve(`tests/fixtures/${name}`));
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    if (url.endsWith("/channels")) return json({ channels: ps.map((p) => ({ channel: p.channel, name: p.name })) });
    if (url.includes(`${QUICK}.jsonl.gz`)) return new Response(new Uint8Array(gz("sburb-nex-fast.jsonl.gz")));
    if (url.includes(`${SLOW}.jsonl.gz`)) return new Response(new Uint8Array(gz("sburb-nex-slow.jsonl.gz")));
    const p = ps.find((x) => url.endsWith("/fights/" + x.channel));
    if (p) return json({ fights: p.fights, history: p.history });
    return new Response("not here", { status: 404 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("the boss view", () => {
  it("boards everyone's times, compares two picked, and reads a page's kills together", async () => {
    relay();
    const compare = vi.fn(),
      open = vi.fn(),
      openBoss = vi.fn();
    render(<Boss boss="nex" page="sburb" openBoss={openBoss} open={open} compare={compare} />);
    const boardEl = await screen.findByRole("region", { name: "every recorded time" });
    const rows = within(boardEl).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[2].textContent)).toEqual(["0:50.40", "0:58.80", "1:05.00", "1:29.40", "2:23.40"]);
    expect(rows[3]).toHaveTextContent("not public");
    expect(rows[2]).toHaveTextContent("not recorded");

    // each page's quickest only
    fireEvent.click(within(boardEl).getByRole("button", { name: "each page's quickest" }));
    expect(within(boardEl).getAllByRole("row")).toHaveLength(3);
    fireEvent.click(within(boardEl).getByRole("button", { name: "each page's quickest" }));

    // two picked: the slower is A
    const go = within(boardEl).getByRole("button", { name: "compare the two picked" });
    expect(go).toBeDisabled();
    fireEvent.click(within(boardEl).getByRole("checkbox", { name: "pick sburb's 0:58.80" }));
    fireEvent.click(within(boardEl).getByRole("checkbox", { name: "pick sburb's 2:23.40" }));
    fireEvent.click(go);
    expect(compare).toHaveBeenCalledWith({ channel: "sburb", id: SLOW }, { channel: "sburb", id: QUICK });
    fireEvent.click(within(rows[0]).getByRole("button", { name: "study it" }));
    expect(open).toHaveBeenCalledWith({ channel: "someone", id: "theirs" });

    // sburb's trend, and their kills read together
    const mine = screen.getByRole("region", { name: "sburb's Nex" });
    expect(within(mine).getByRole("img", { name: /sburb's Nex times: 3 kills, quickest 58\.8 s/ })).toBeInTheDocument();
    fireEvent.click(within(mine).getByRole("button", { name: "read sburb's 2 Nex fights" }));
    expect(await within(mine).findByText(/2 kills of Nex read\. The quickest: 0:58\.80/)).toBeInTheDocument();
    expect(within(mine).getByRole("img", { name: "where sburb stood, over 2 kills" })).toBeInTheDocument();
    expect(within(mine).getByRole("button", { name: "blood" })).toHaveAttribute("aria-pressed", "true");
    // the key names only animations drawn in the stretch chosen (it once named the fight's commonest, absent in blood)
    const keyed = (stretch: string) => {
      const what = within(mine).getByRole("img", { name: `what Nex did in ${stretch}, in 2 kills` });
      const named = [...what.previousElementSibling!.textContent!.matchAll(/animation (\d+)/g)].map((m) => m[1]);
      const drawn = new Set([...what.querySelectorAll("title")].map((t) => /animation (\d+)/.exec(t.textContent!)?.[1]));
      expect(named.length).toBeGreaterThan(0);
      for (const a of named) expect(drawn).toContain(a);
    };
    keyed("blood");
    fireEvent.click(within(mine).getByRole("button", { name: "Zaros" }));
    keyed("Zaros");

    // another page's
    fireEvent.click(within(mine).getByRole("button", { name: "Someone" }));
    expect(openBoss).toHaveBeenCalledWith("nex", "someone");
  });

  it("lists every boss from the front page, and opens one", async () => {
    relay();
    history.replaceState(null, "", "/?b=");
    render(<App />);
    const list = await screen.findByRole("region", { name: "every boss" });
    fireEvent.click(within(list).getByRole("button", { name: "Nex" }));
    expect(location.search).toBe("?b=nex");
    expect(await screen.findByRole("region", { name: "Nex across every page" })).toHaveTextContent("5 kill times and 3 public fights across 2 pages");
  });
});
