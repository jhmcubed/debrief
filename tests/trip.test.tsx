import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import App from "../src/App";
import type { FightMeta } from "../src/relay";
import { forgetTrips, stepWord, tripOf } from "../src/trip";
import { readRoute, writeRoute } from "../src/url";

const QUICK = "m1jV6hHBoE1b-RtMsZt66g";
const SLOW = "uBiIMn2U-balKiow4qAnmw";
const TRIP = "tripABCDEFGH";

afterEach(() => {
  vi.unstubAllGlobals();
  forgetTrips();
  history.replaceState(null, "", "/");
});

// (made-up lists round sburb's own two Nex recordings, kept as test data with their say-so)
const fight = (id: string, o: Partial<FightMeta> = {}): FightMeta => ({
  id,
  foe: "Nex",
  label: "Nex",
  at: 1764547200000,
  ticks: 200,
  died: false,
  taken: 0,
  dealt: 0,
  size: 150_000,
  public: true,
  ...o,
});
const trip = (no: number, end?: string) => ({ id: TRIP, no, ...(end ? { end } : {}) });

function list(): FightMeta[] {
  return [
    // (out of order on purpose: a trip's order is its numbers')
    fight(QUICK, { trip: trip(2, "left"), at: 1764547500000, dealt: 900, taken: 120, times: [{ boss: "Nex", time: "0:58.80", t: 98, pb: "0:48.60" }] }),
    fight(SLOW, { trip: trip(1), dealt: 1400, taken: 300, times: [{ boss: "Nex", time: "2:23.40", t: 239 }] }),
    fight("alone-fight-0000000000", { foe: "Mad Angel", label: "Mad Angel" }),
  ];
}

function relay(fights = list()) {
  const gz = (name: string) => readFileSync(resolve(`tests/fixtures/${name}`));
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes(`${QUICK}.jsonl.gz`)) return new Response(new Uint8Array(gz("sburb-nex-fast.jsonl.gz")));
    if (url.includes(`${SLOW}.jsonl.gz`)) return new Response(new Uint8Array(gz("sburb-nex-slow.jsonl.gz")));
    if (/\/fights\/sburb(\?|$)/.test(url)) return new Response(JSON.stringify({ fights, history: [] }), { headers: { "content-type": "application/json" } });
    return new Response("not here", { status: 404 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("a trip", () => {
  it("is in the address, and never with a compare", () => {
    const r = readRoute(`?f=sburb/${QUICK}&trip=1&t=40`);
    expect(r).toMatchObject({ fight: { channel: "sburb", id: QUICK }, trip: true, t: 40, three: false });
    expect(writeRoute(r)).toBe(`?f=sburb/${QUICK}&trip=1&t=40`);
    expect(readRoute(`?f=sburb/${QUICK}&vs=sburb/${SLOW}&trip=1`).trip).toBeUndefined();
    expect(readRoute(`?f=sburb/${QUICK}`).trip).toBeUndefined();
  });

  it("is found in a page's list in its own order, and a fight alone has none", () => {
    expect(tripOf(list(), QUICK)!.map((f) => f.id)).toEqual([SLOW, QUICK]);
    expect(tripOf(list(), "alone-fight-0000000000")).toBe(null);
    // (a trip whose other recordings are gone is a fight alone)
    expect(tripOf(list().slice(0, 1), QUICK)).toBe(null);
    // (a run of short visits sent before the plugin gave them a trip: one, as the profile shows it, ended by the kill)
    const corp = (id: string, at: number, ticks: number) => fight(id, { foe: "Corporeal Beast", at, ticks });
    const visits = [corp("v1", 0, 60), corp("v2", 120_000, 50), corp("v3", 240_000, 900), corp("later", 9_000_000, 60)];
    expect(tripOf(visits, "v2")!.map((f) => [f.id, stepWord(f, true), f.trip!.id])).toEqual([
      ["v1", "visit", "v:v1"],
      ["v2", "visit", "v:v1"],
      ["v3", "kill", "v:v1"],
    ]);
    expect(tripOf(visits, "later")).toBe(null);
    expect(stepWord(fight("x", { died: true }), false)).toBe("fell");
    expect(stepWord(fight("x", { ticks: 40 }), true)).toBe("visit");
    expect(stepWord(fight("x", { ticks: 40 }), false)).toBe("kill");
  });

  it("opens whole: its kills one by one, their times, and every recording read together", async () => {
    const f = relay();
    history.replaceState(null, "", `/?f=sburb/${QUICK}&trip=1&t=40`);
    render(<App />);
    const one = await screen.findByRole("region", { name: "the trip, one by one" });
    // (the list read naming the fight, so an unlisted trip comes whole)
    expect(f.mock.calls.some(([u]) => String(u).endsWith(`/fights/sburb?with=${QUICK}`))).toBe(true);
    expect(screen.getByRole("region", { name: "a trip at Nex" })).toHaveTextContent("2 kills, then left");
    const rows = within(one).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[2].textContent)).toEqual(["2:23.40", "0:58.80"]);
    expect(rows[1]).toHaveAttribute("aria-current", "true");
    expect(rows[1]).toHaveTextContent("opened here");
    expect(screen.getByRole("img", { name: /Nex in this trip: 2 kills, quickest 58\.8 s/ })).toBeInTheDocument();
    const together = screen.getByRole("region", { name: "the trip read together" });
    expect(await within(together).findByText(/2 kills of Nex read\. The quickest: 0:58\.80/)).toBeInTheDocument();
    expect(within(together).getByRole("img", { name: "where you stood, over 2 kills" })).toBeInTheDocument();

    // two picked: the slower is A
    fireEvent.click(within(one).getByRole("checkbox", { name: "pick kill 2" }));
    fireEvent.click(within(one).getByRole("checkbox", { name: "pick kill 1" }));
    fireEvent.click(within(one).getByRole("button", { name: "compare the two picked" }));
    expect(location.search).toBe(`?f=sburb/${SLOW}&vs=sburb/${QUICK}`);
  });

  it("studies the kill it was opened at, at its tick, which says it's in a trip and goes back to it", async () => {
    relay();
    history.replaceState(null, "", `/?f=sburb/${QUICK}&trip=1&t=40`);
    render(<App />);
    const one = await screen.findByRole("region", { name: "the trip, one by one" });
    fireEvent.click(within(within(one).getAllByRole("row")[2]).getByRole("button", { name: "study it" }));
    expect(location.search).toBe(`?f=sburb/${QUICK}&t=40`);
    const strip = await screen.findByRole("navigation", { name: "its trip" });
    expect(strip).toHaveTextContent("kill 2 of a trip of 2");
    expect(within(strip).queryByRole("button", { name: /kill 3/ })).toBe(null);
    fireEvent.click(within(strip).getByRole("button", { name: "‹ kill 1" }));
    expect(location.search).toBe(`?f=sburb/${SLOW}`);
    fireEvent.click(within(await screen.findByRole("navigation", { name: "its trip" })).getByRole("button", { name: "the whole trip" }));
    expect(location.search).toMatch(new RegExp(`^\\?f=sburb/${SLOW}&trip=1`));
    expect(await screen.findByRole("region", { name: "the trip, one by one" })).toBeInTheDocument();
  });

  it("says when the fight isn't part of one, and studies it alone", async () => {
    relay();
    history.replaceState(null, "", `/?f=sburb/alone-fight-0000000000&trip=1`);
    render(<App />);
    expect(await screen.findByText(/isn't part of a trip/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "study it alone" }));
    expect(location.search).toBe(`?f=sburb/alone-fight-0000000000`);
  });
});
