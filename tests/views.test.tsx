import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Profiler } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../src/App";
import { study } from "../src/analysis/study";
import { ECHO_MS } from "../src/replay/bridge";
import { createTimeline } from "../src/timeline/store";
import { Timeline } from "../src/timeline/Timeline";
import type { Lane } from "../src/timeline/lanes";
import { Home } from "../src/views/Home";
import { Study } from "../src/views/Study";
import { fixture } from "./fixtures";

const QUICK_NEX = "m1jV6hHBoE1b-RtMsZt66g";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A relay that answers from a table, and 404s the rest. */
function relay(routes: Record<string, () => Response>) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    for (const [part, answer] of Object.entries(routes)) if (url.includes(part)) return answer();
    return new Response("not here", { status: 404 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

describe("the front page", () => {
  it("opens a demo, lists the pages and a page's fights", async () => {
    relay({
      "/channels": () => json({ channels: [{ channel: "sburb", name: "sburb" }, { channel: "someone", name: "someone" }] }),
      "/fights/sburb": () =>
        json({
          fights: [{ id: QUICK_NEX, foe: "Nex", label: "Nex", at: 1764547200000, ticks: 104, died: false, taken: 40, dealt: 47, size: 153600, public: true, times: [{ boss: "Nex", time: "0:58.80", t: 97 }], kept: true }],
          history: [],
        }),
    });
    const open = vi.fn();
    const choosePage = vi.fn();
    const { rerender } = render(<Home page={null} open={open} choosePage={choosePage} />);

    fireEvent.click(screen.getByRole("button", { name: /Nex, a quick kill/ }));
    expect(open).toHaveBeenCalledWith("sburb", QUICK_NEX);

    fireEvent.click(await screen.findByRole("button", { name: "someone" }));
    expect(choosePage).toHaveBeenCalledWith("someone");

    rerender(<Home page="sburb" open={open} choosePage={choosePage} />);
    const row = (await screen.findByText("0:58.80")).closest("tr")!;
    expect(within(row).getByText("kept")).toBeInTheDocument();
    expect(within(row).getByText("150 KB")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button"));
    expect(open).toHaveBeenLastCalledWith("sburb", QUICK_NEX);
  });

  it("says so when the relay doesn't answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    render(<Home page={null} open={() => {}} choosePage={() => {}} />);
    expect(await screen.findByText(/the relay didn't answer/)).toBeInTheDocument();
  });
});

describe("the study", () => {
  it("shows the fight in numbers, follows the keys, and links to the tick in 3D", async () => {
    const s = study(await fixture("nexFast"));
    render(<Study study={s} channel="sburb" id={QUICK_NEX} />);

    const summary = screen.getByRole("region", { name: "the fight in numbers" });
    expect(within(summary).getByText("0:58.80", { exact: false })).toBeInTheDocument();
    expect(within(summary).getByText(/best 0:48\.60/)).toBeInTheDocument();
    expect(within(summary).getByText(/12 Twisted bow/)).toBeInTheDocument();

    const watch = screen.getByRole("link", { name: /in 3D on outside\.wiki/ });
    expect(watch).toHaveAttribute("href", `https://outside.wiki/sburb/fight/${QUICK_NEX}?t=0`);

    act(() => void fireEvent.keyDown(window, { key: "ArrowRight", shiftKey: true }));
    expect(watch).toHaveAttribute("href", `https://outside.wiki/sburb/fight/${QUICK_NEX}?t=10`);
    expect(screen.getByRole("region", { name: "at this tick" })).toHaveTextContent("at tick 10");

    // n: the next stretch of lost ticks
    act(() => void fireEvent.keyDown(window, { key: "n" }));
    const firstLost = Array.from(s.lost.state).findIndex((x, t) => t > 10 && x === 3);
    expect(watch).toHaveAttribute("href", expect.stringMatching(new RegExp(`\\?t=${firstLost}$`)));

    // End and Home: the ends of the fight, with the page kept where it is (not scrolled to its bottom or top)
    let scrolled = true;
    act(() => void (scrolled = fireEvent.keyDown(window, { key: "End" })));
    expect(scrolled).toBe(false);
    expect(Number(/t=(\d+)$/.exec(watch.getAttribute("href")!)![1])).toBeGreaterThan(firstLost);
    act(() => void (scrolled = fireEvent.keyDown(window, { key: "Home" })));
    expect(scrolled).toBe(false);
    expect(watch).toHaveAttribute("href", expect.stringMatching(/\?t=0$/));
  });

  it("opens with the 3D view on the playhead, follows it, and closes it when asked", async () => {
    const s = study(await fixture("nexFast"));
    const onThree = vi.fn();
    // (as an address without 3d=0 has it)
    render(<Study study={s} channel="sburb" id={QUICK_NEX} t={25} three onThree={onThree} />);
    expect(screen.getByRole("button", { name: "3D here" })).toHaveAttribute("aria-pressed", "true");
    const pane = screen.getByRole("region", { name: "the fight in 3D" });
    const frame = within(pane).getByTitle("the fight in 3D, on outside.wiki") as HTMLIFrameElement;
    expect(frame).toHaveAttribute("src", `https://outside.wiki/sburb/fight/${QUICK_NEX}?embed=1&t=25`);
    expect(within(pane).getByRole("status")).toHaveTextContent(/opening the scene/);

    const from = (event: string, t: number) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", { data: { type: "outside-replay", event, t, ticks: 103, playing: false }, origin: "https://outside.wiki", source: frame.contentWindow }),
        );
      });
    from("ready", 25);
    expect(within(pane).getByRole("status")).toHaveTextContent(/on the playhead/);
    // (past the echo of its first seek) its trace dragged to tick 40: the playhead follows
    await act(() => new Promise((r) => setTimeout(r, ECHO_MS + 20)));
    from("tick", 40);
    expect(screen.getByRole("region", { name: "at this tick" })).toHaveTextContent("at tick 40");

    act(() => void fireEvent.keyDown(window, { key: "3" }));
    expect(screen.queryByRole("region", { name: "the fight in 3D" })).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
    expect(onThree).toHaveBeenLastCalledWith(false);

    fireEvent.click(screen.getByRole("button", { name: "3D here" }));
    expect(onThree).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("region", { name: "the fight in 3D" })).toBeInTheDocument();
  });

  it("starts with the 3D view closed on a phone, and opens it when asked", async () => {
    const s = study(await fixture("nexFast"));
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(max-width: 760px)", media: q, addEventListener() {}, removeEventListener() {} }));
    try {
      render(<Study study={s} channel="sburb" id={QUICK_NEX} three />);
      expect(document.querySelector("iframe")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "3D here" }));
      expect(screen.getByRole("region", { name: "the fight in 3D" })).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("makes no frame when the address has the 3D view closed", async () => {
    const s = study(await fixture("nexFast"));
    render(<Study study={s} channel="sburb" id={QUICK_NEX} three={false} />);
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("button", { name: "3D here" })).toHaveAttribute("aria-pressed", "false");
  });

  it("starts without the 3D view when the relay doesn't have the fight for everyone, and says why when asked", async () => {
    const s = study(await fixture("nexFast"));
    render(<Study study={s} channel="sburb" id={QUICK_NEX} three relayHasIt={false} />);
    expect(screen.queryByRole("region", { name: "the fight in 3D" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "3D here" }));
    const pane = screen.getByRole("region", { name: "the fight in 3D" });
    expect(within(pane).getByText(/can't show this fight in 3D/)).toBeInTheDocument();
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("filters the log, and a line moves the playhead to its tick", async () => {
    const s = study(await fixture("nexFast"));
    render(<Study study={s} channel="sburb" id={QUICK_NEX} />);
    const log = screen.getByRole("list", { name: "every line, by tick" });

    const first = s.attacks[0];
    fireEvent.click(within(log).getAllByText("Twisted bow")[0]);
    expect(screen.getByRole("region", { name: "at this tick" })).toHaveTextContent(`at tick ${first.t}`);

    const attacks = screen.getByRole("button", { name: "attacks" });
    expect(attacks).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(attacks);
    expect(attacks).toHaveAttribute("aria-pressed", "false");
    expect(within(log).queryByText("Twisted bow")).toBeNull();

    // chat starts hidden
    expect(screen.getByRole("button", { name: "chat" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("the timeline", () => {
  it("moves the playhead and the pointer without a React render or a lane redrawn", () => {
    const tl = createTimeline(500);
    const draw = vi.fn();
    const lanes: Lane[] = [{ id: "a", label: "a lane", height: 20, draw }];
    let commits = 0;
    render(
      <Profiler id="tl" onRender={() => commits++}>
        <Timeline tl={tl} lanes={lanes} format={String} />
      </Profiler>,
    );
    const mounted = commits;
    const drawn = draw.mock.calls.length;
    expect(drawn).toBeGreaterThan(0);

    act(() => {
      for (let t = 0; t < 300; t++) {
        tl.seek(t);
        tl.set({ hover: t + 0.5 });
      }
    });
    expect(commits).toBe(mounted);
    expect(draw.mock.calls.length).toBe(drawn);

    // a zoom is a new view: the lanes draw it, still without React
    act(() => tl.zoom(0.5, 250));
    expect(draw.mock.calls.length).toBe(drawn + 1);
    expect(commits).toBe(mounted);
  });

  it("reads the tick under a still pointer when the view moves under it", () => {
    const tl = createTimeline(500);
    const lanes: Lane[] = [{ id: "a", label: "a lane", height: 20, draw: () => {}, describe: (t) => `at ${t}` }];
    const { container } = render(<Timeline tl={tl} lanes={lanes} format={(t) => `tick ${t}`} />);
    const overlay = container.querySelector<HTMLCanvasElement>(".tl-overlay")!;
    overlay.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 20, right: 500, bottom: 20, x: 0, y: 0, toJSON: () => ({}) });
    const tip = container.querySelector<HTMLElement>(".tl-tip")!;

    // the pointer at 100px over the whole fight: tick 100
    fireEvent.pointerMove(overlay, { clientX: 100, clientY: 10 });
    expect(tip).toHaveTextContent("tick 100");

    // the view moves on (as the n key or playback moves it) and the pointer doesn't: the tick under it now
    act(() => tl.set({ from: 200, to: 300 }));
    expect(Math.floor(tl.get().hover!)).toBe(220);
    expect(tip).toHaveTextContent("tick 220");
    expect(tip).toHaveTextContent("a lane: at 220");

    // gone once the pointer leaves, and a later move of the view doesn't bring it back
    fireEvent.pointerLeave(overlay);
    act(() => tl.set({ from: 0, to: 500 }));
    expect(tl.get().hover).toBeNull();
    expect(tip).not.toBeVisible();
  });

  it("zooms with the wheel", () => {
    const tl = createTimeline(500);
    const { container } = render(<Timeline tl={tl} lanes={[]} format={String} />);
    fireEvent.wheel(container.querySelector(".tl-overlay")!, { deltaY: -300 });
    expect(tl.get().to - tl.get().from).toBeLessThan(500);
  });
});

describe("the app", () => {
  it("reads a demo from the site's own copy once the relay has let it go", async () => {
    const copy = readFileSync(resolve(`public/demo/sburb-${QUICK_NEX}.jsonl.gz`));
    const fetch = relay({ [`demo/sburb-${QUICK_NEX}`]: () => new Response(new Uint8Array(copy), { headers: { "content-type": "application/gzip" } }) });
    history.replaceState(null, "", `/?f=sburb/${QUICK_NEX}&t=40`);
    render(<App />);
    expect(await screen.findByText(/Read from this site's copy/)).toBeInTheDocument();
    expect(fetch.mock.calls.map((c) => String(c[0]))).toEqual([
      `https://relay.ghillie.workers.dev/fights/sburb/${QUICK_NEX}.jsonl.gz`,
      `http://localhost:3000/demo/sburb-${QUICK_NEX}.jsonl.gz`,
    ]);
    // (where the address said)
    expect(screen.getByRole("region", { name: "at this tick" })).toHaveTextContent("at tick 40");
    expect(document.title).toBe("Nex · debrief");
  });

  it("says why when a fight can't be read", async () => {
    relay({});
    history.replaceState(null, "", "/?f=someone/gone");
    render(<App />);
    expect(await screen.findByText(/this fight couldn't be read: the recording didn't come \(404\)/)).toBeInTheDocument();
  });
});
