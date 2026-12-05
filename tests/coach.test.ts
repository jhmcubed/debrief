import { study } from "../src/analysis/study";
import { TICK_LOST } from "../src/analysis/combat";
import { coach, compareKills, lostStretches, recapFacts } from "../src/coach/coach";
import { fixture } from "./fixtures";

// sburb's own kills (tests/fixtures), read by the coach: every number here was checked against Debrief's own lanes.

describe("the coach", () => {
  it("finds the longest stretches of lost ticks, each in its phase", async () => {
    const s = study(await fixture("nexSlow"));
    const c = coach(s);
    expect(c.lostTicks).toBe(9);
    expect(c.lostStretches).toEqual([
      { from: 68, to: 70, ticks: 3, phase: "Umbra" },
      { from: 137, to: 138, ticks: 2, phase: "blood" },
      { from: 60, to: 60, ticks: 1, phase: "shadow" },
    ]);
    // (each stretch is lost ticks only, and bounded by ticks that aren't)
    for (const x of c.lostStretches) {
      for (let t = x.from; t <= x.to; t++) expect(s.lost.state[t]).toBe(TICK_LOST);
      expect(s.lost.state[x.from - 1]).not.toBe(TICK_LOST);
      expect(s.lost.state[x.to + 1]).not.toBe(TICK_LOST);
    }
    expect(lostStretches(s, 10).reduce((a, x) => a + x.ticks, 0)).toBe(9);
  });

  it("says what was up as each hit landed", async () => {
    const c = coach(study(await fixture("duke")));
    expect(c.hitsTaken).toBe(27);
    expect(c.damageTaken).toBe(99);
    expect(c.damageTakenUnprotected).toBe(10);
    expect(c.biggestHits[0]).toEqual({ t: 325, amount: 24, protected: true, prayer: "protect from melee" });
    expect(c.biggestHits[1]).toEqual({ t: 222, amount: 10, protected: false, prayer: null });
  });

  it("counts swaps, specials and the ticks with no protection prayer up", async () => {
    const angel = coach(study(await fixture("madAngel")));
    expect(angel.weaponSwaps).toBe(1);
    expect(angel.specials).toBe(1);
    expect(angel.lostAfterSwaps).toBe(0);
    expect(coach(study(await fixture("nexSlow"))).protectionOffTicks).toBe(13);
    expect(coach(study(await fixture("nexFast"))).protectionOffTicks).toBe(0);
  });

  it("picks a moment to practise from", async () => {
    expect(coach(study(await fixture("nexSlow"))).practise).toEqual({ t: 65, why: "the longest stretch of lost ticks (3)" });
    expect(coach(study(await fixture("duke"))).practise).toEqual({ t: 320, why: "the biggest hit you took (24)" });
  });

  it("lines two kills up phase by phase and says where the time went", async () => {
    const c = compareKills(study(await fixture("nexSlow")), study(await fixture("nexFast")));
    expect(c.by).toBe("phases");
    const blood = c.stretches.find((x) => x.name === "blood")!;
    expect(blood).toEqual({ name: "blood", a: 54, b: 9, diff: 45 });
    expect(c.stretches.reduce((m, x) => (x.diff > m.diff ? x : m)).name).toBe("blood");
    expect(c.total).toEqual({ a: 240, b: 97, diff: 143 });
  });

  it("gives the recap numbers only, the same every time", async () => {
    const c = coach(study(await fixture("nexSlow")));
    const f = recapFacts(c);
    expect(f.lost_stretches[0]).toEqual({ from: 68, ticks: 3, phase: 4 });
    expect(f.phase_ticks).toEqual([21, 16, 29, 18, 54, 15, 20, 17, 50]);
    const strings: string[] = [];
    JSON.stringify(f, (_k, v) => (typeof v === "string" && strings.push(v), v));
    expect(strings).toEqual([]);
    expect(JSON.stringify(recapFacts(coach(study(await fixture("nexSlow")))))).toBe(JSON.stringify(f));
  });
});
