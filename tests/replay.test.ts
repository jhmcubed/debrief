import { bridgeReplay, ECHO_MS, SEEK_EVERY_MS, SETTLE_MS } from "../src/replay/bridge";
import { embedUrl, OUTSIDE } from "../src/relay";
import { createTimeline } from "@jhmcubed/timeline/store";

/** a message from the replay; with a speed, it's one that can be told one (outside.wiki from 12/03/2026) */
const msg = (event: string, t = 0, playing = false, speed?: number) => ({ type: "outside-replay", event, t, ticks: 100, playing, ...(speed != null ? { speed } : {}) });

/** The page's window, as far as the bridge sees it: something to hear messages on. */
function fakeHost() {
  let heard: ((e: MessageEvent) => void) | null = null;
  return {
    addEventListener: (_: string, fn: EventListener) => void (heard = fn as (e: MessageEvent) => void),
    removeEventListener: (_: string, fn: EventListener) => void (heard === (fn as unknown) && (heard = null)),
    send: (data: unknown, from: { origin?: string; source?: unknown } = {}) =>
      heard?.({ data, origin: from.origin ?? OUTSIDE, source: from.source ?? null } as MessageEvent),
    get listening() {
      return !!heard;
    },
  };
}

function setup(at = 0) {
  const tl = createTimeline(100, { t: at });
  const frame = { postMessage: vi.fn() };
  const host = fakeHost();
  const status = vi.fn();
  const escape = vi.fn();
  const stop = bridgeReplay({ tl, target: () => frame as unknown as Window, host, onStatus: status, onEscape: escape, now: () => Date.now() });
  return {
    tl,
    host,
    status,
    escape,
    stop,
    /** a message from the frame */
    from: (data: unknown, opts: { origin?: string; source?: unknown } = {}) => host.send(data, { source: frame, ...opts }),
    /** what it was told, as "cmd t", and forgotten */
    sent() {
      const out = frame.postMessage.mock.calls.map(([m, origin]) => {
        expect(origin).toBe(OUTSIDE);
        return m.cmd + (m.t != null ? " " + Math.round(m.t * 100) / 100 : "") + (m.speed != null ? " " + m.speed : "");
      });
      frame.postMessage.mockClear();
      return out;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  // (the timeline's own clock stays still: its playhead is moved by hand here)
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the 3D view's bridge", () => {
  it("opens outside.wiki's replay as a frame, on a tick", () => {
    expect(embedUrl("sburb", "m1jV6hHBoE1b-RtMsZt66g", 41.7)).toBe("https://outside.wiki/sburb/fight/m1jV6hHBoE1b-RtMsZt66g?embed=1&t=41");
  });

  it("says nothing until the replay is ready, then puts it on the playhead", () => {
    const b = setup(12);
    expect(b.status).toHaveBeenLastCalledWith("opening");
    b.tl.seek(20);
    expect(b.sent()).toEqual([]);
    b.from(msg("ready", 12));
    expect(b.status).toHaveBeenLastCalledWith("ready");
    expect(b.sent()).toEqual(["seek 20"]);
  });

  it("hears only outside.wiki, and only from its frame", () => {
    const b = setup();
    b.from(msg("ready"), { origin: "https://elsewhere.example" });
    b.from(msg("ready"), { source: {} });
    b.from({ type: "something-else", event: "ready" });
    b.from("ready");
    b.from(null);
    expect(b.status).not.toHaveBeenCalledWith("ready");
    expect(b.sent()).toEqual([]);
  });

  it("follows a dragged playhead with ten seeks a second at most, landing where it stopped", () => {
    const b = setup();
    b.from(msg("ready"));
    b.sent();
    vi.advanceTimersByTime(SEEK_EVERY_MS);
    for (let t = 1; t <= 40; t++) {
      b.tl.seek(t);
      vi.advanceTimersByTime(5);
    }
    vi.advanceTimersByTime(SEEK_EVERY_MS);
    const seeks = b.sent();
    expect(seeks.length).toBeGreaterThanOrEqual(2);
    expect(seeks.length).toBeLessThanOrEqual(3);
    expect(seeks.at(-1)).toBe("seek 40");
  });

  it("at 1× lets it play on its own clock, put right when it drifts or the playhead jumps", () => {
    const b = setup(10);
    b.from(msg("ready", 10));
    b.sent();
    b.tl.play();
    // (it's already there: no jump)
    expect(b.sent()).toEqual(["play"]);

    // both clocks running together: nothing to say
    b.tl.set({ t: 10.5 });
    b.tl.set({ t: 11 });
    vi.advanceTimersByTime(ECHO_MS);
    b.from(msg("tick", 11.2, true));
    expect(b.sent()).toEqual([]);

    // its scene still loading, it's fallen behind: put where the playhead is by the clock (11, and 400 ms on)
    b.from(msg("tick", 9, true));
    expect(b.sent()).toEqual(["seek 11.67"]);
    // and behind again straight after: given a moment to settle first
    vi.advanceTimersByTime(ECHO_MS);
    b.from(msg("tick", 9.5, true));
    expect(b.sent()).toEqual([]);
    vi.advanceTimersByTime(SETTLE_MS);
    b.from(msg("tick", 9.5, true));
    expect(b.sent()).toEqual(["seek 14.83"]);

    // a late frame (the page busy for 900 ms) takes a long step: not a jump
    b.tl.set({ t: 15 });
    vi.advanceTimersByTime(900);
    b.tl.set({ t: 16.5 });
    expect(b.sent()).toEqual([]);

    // a click on the timeline while playing
    b.tl.seek(40);
    expect(b.sent()).toEqual(["seek 40"]);

    b.tl.pause();
    expect(b.sent()).toEqual(["pause"]);
  });

  it("at another speed keeps a replay that can't be told one paused, and moves it by seeks", () => {
    const b = setup();
    b.from(msg("ready"));
    b.sent();
    vi.advanceTimersByTime(SEEK_EVERY_MS);
    b.tl.set({ rate: 2 });
    b.tl.play();
    expect(b.sent()).toEqual([]);
    b.tl.set({ t: 0.4 });
    expect(b.sent()).toEqual(["seek 0.4"]);

    b.tl.set({ t: 0.9 });
    vi.advanceTimersByTime(SEEK_EVERY_MS);
    expect(b.sent()).toEqual(["seek 0.9"]);

    // and to 1× while playing: it plays on its own from there
    b.tl.set({ rate: 1 });
    expect(b.sent()).toEqual(["play"]);
  });

  it("at 2× and 4× tells a replay that can take a speed, and lets it play on its own clock", () => {
    const b = setup(10);
    b.from(msg("ready", 10, false, 1));
    expect(b.sent()).toEqual(["seek 10"]);
    vi.advanceTimersByTime(SEEK_EVERY_MS);
    b.tl.set({ rate: 2 });
    b.tl.play();
    expect(b.sent()).toEqual(["speed 2", "play"]);

    // both clocks running together (the playhead moving with the clock, at 2×): no seeks at all
    for (let k = 1; k <= 6; k++) {
      vi.advanceTimersByTime(SEEK_EVERY_MS);
      b.tl.set({ t: 10 + (k * SEEK_EVERY_MS * 2) / 600 });
    }
    expect(b.sent()).toEqual([]);

    // 4× while playing: told, and still left to play
    b.tl.set({ rate: 4 });
    expect(b.sent()).toEqual(["speed 4"]);

    // adrift is a tick's worth times the speed: the playhead is at 14.67 by the clock; two and a half behind at 4× is
    // near enough, six isn't
    vi.advanceTimersByTime(ECHO_MS);
    b.from(msg("tick", 12.2, true, 4));
    expect(b.sent()).toEqual([]);
    b.from(msg("tick", 8, true, 4));
    expect(b.sent()).toEqual(["seek 14.67"]);

    b.tl.pause();
    expect(b.sent()).toEqual(["pause", "seek 12"]);
  });

  it("takes a speed changed inside it as Debrief's, and plays along with its own play at its speed", () => {
    const b = setup(5);
    b.from(msg("ready", 5, false, 1));
    vi.advanceTimersByTime(ECHO_MS + 1);
    b.sent();

    // its play button, at 2× (its keys set it): Debrief plays from its tick at 2×
    b.from(msg("tick", 6, true, 2));
    expect(b.tl.get()).toMatchObject({ t: 6, playing: true, rate: 2 });
    // its ] key while both play: 4× here too
    b.from(msg("tick", 6.5, true, 4));
    expect(b.tl.get().rate).toBe(4);
    // a speed Debrief hasn't got isn't taken
    b.from(msg("tick", 7, true, 3));
    expect(b.tl.get().rate).toBe(4);
    // none of it told back
    vi.advanceTimersByTime(1000);
    expect(b.sent()).toEqual([]);
  });

  it("brings back what's done inside it: a drag on its trace, its play and its pause", () => {
    const b = setup(5);
    b.from(msg("ready", 5));
    vi.advanceTimersByTime(ECHO_MS + 1);
    b.sent();

    b.from(msg("tick", 30, false));
    expect(b.tl.get()).toMatchObject({ t: 30, playing: false });

    b.tl.set({ rate: 0.5 });
    b.from(msg("tick", 31, true));
    expect(b.tl.get()).toMatchObject({ t: 31, playing: true, rate: 1 });

    b.from(msg("tick", 35.5, false));
    expect(b.tl.get()).toMatchObject({ t: 35.5, playing: false });

    // none of it is sent back
    vi.advanceTimersByTime(1000);
    expect(b.sent()).toEqual([]);
  });

  it("hears its own pause button even straight after it was put right", () => {
    const b = setup(10);
    b.from(msg("ready", 10));
    b.tl.play();
    vi.advanceTimersByTime(ECHO_MS);
    for (const t of [10.5, 11, 11.5, 12]) b.tl.set({ t });
    expect(b.sent()).toEqual(["seek 10", "play"]);
    b.from(msg("tick", 10.5, true));
    expect(b.sent()).toEqual(["seek 12"]);
    vi.advanceTimersByTime(100);
    b.from(msg("tick", 12.3, false));
    expect(b.tl.get()).toMatchObject({ t: 12.3, playing: false });
    expect(b.sent()).toEqual([]);
  });

  it("doesn't take a paused tick that crossed its play for a pause", () => {
    const b = setup(10);
    b.from(msg("ready", 10));
    vi.advanceTimersByTime(ECHO_MS);
    b.tl.play();
    b.from(msg("tick", 10, false));
    expect(b.tl.get().playing).toBe(true);
  });

  it("doesn't take its answer to an earlier seek for a person's doing", () => {
    const b = setup();
    b.from(msg("ready"));
    vi.advanceTimersByTime(ECHO_MS + 1);
    b.tl.seek(50);
    b.tl.seek(60);
    b.from(msg("tick", 50, false));
    expect(b.tl.get().t).toBe(60);
    vi.advanceTimersByTime(SEEK_EVERY_MS);
    expect(b.sent()).toEqual(["seek 0", "seek 50", "seek 60"]);
  });

  it("says when the replay is slow to come, and goes on waiting", () => {
    const b = setup();
    vi.advanceTimersByTime(25000);
    expect(b.status).toHaveBeenLastCalledWith("slow");
    b.from(msg("ready"));
    expect(b.status).toHaveBeenLastCalledWith("ready");
  });

  it("passes on Escape, and stops listening when it's closed", () => {
    const b = setup();
    b.from(msg("ready"));
    b.from(msg("escape"));
    expect(b.escape).toHaveBeenCalledOnce();
    b.sent();
    b.stop();
    expect(b.host.listening).toBe(false);
    b.tl.seek(3);
    vi.advanceTimersByTime(1000);
    expect(b.sent()).toEqual([]);
  });
});
