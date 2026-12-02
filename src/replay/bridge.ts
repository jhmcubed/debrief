import { OUTSIDE } from "../relay";
import type { Timeline } from "../timeline/store";

/**
 * Keeps outside.wiki's 3D replay, embedded in a frame, on Debrief's playhead. The two talk the way outside.wiki's own
 * profile talks to its replays: window messages of type "outside-replay", only from and to outside.wiki's origin.
 *
 *   to it     {cmd: "play" | "pause" | "seek", t}
 *   from it   {event: "ready" | "tick" | "ended" | "escape", t, ticks, playing}
 *             ready once the fight is open and the 3D scene has come; tick a few times a second while it plays, and
 *             once after a jump
 *
 * Debrief's timeline leads. At 1× the replay plays on its own clock (smoother than being pushed), put right whenever
 * it drifts more than a tick, as it does while its scene is still loading. At any other speed (the replay can't be
 * told one) it's paused and moved by seeks, ten a second at most. What's done inside the frame comes back: dragging
 * its trace moves the playhead, and its own play button plays both.
 */
export type ReplayStatus = "opening" | "ready" | "slow";

export interface ReplayBridgeOptions {
  tl: Timeline;
  /** the frame's window, once it has one */
  target: () => Window | null;
  /** where its messages arrive (the page) */
  host?: Pick<Window, "addEventListener" | "removeEventListener">;
  origin?: string;
  onStatus?(s: ReplayStatus): void;
  /** Escape was pressed inside it with nothing of its own to close */
  onEscape?(): void;
  /** how long to wait for "ready" before saying it's slow (it goes on waiting) */
  patienceMs?: number;
  now?: () => number;
}

export interface ReplayMessage {
  type: "outside-replay";
  event: "ready" | "tick" | "ended" | "escape" | string;
  t: number;
  ticks: number;
  playing: boolean;
}

/** at most this often, a seek while the playhead is dragged or played at another speed */
export const SEEK_EVERY_MS = 100;
/** what comes back from it this soon after a command is that command's echo, not a person's doing */
export const ECHO_MS = 400;
/** more than this apart while both play, and it's put right */
export const DRIFT_TICKS = 1;
/** but not again this soon: a jump makes it draw a heavy frame or two, and it needs a moment to settle */
export const SETTLE_MS = 1500;
/** a tick that says it's paused, this soon after it was told to play, was on its way before the word came */
const PLAY_CROSSING_MS = 150;

export function bridgeReplay(o: ReplayBridgeOptions): () => void {
  const { tl } = o;
  const origin = o.origin ?? OUTSIDE;
  const host = o.host ?? window;
  const now = o.now ?? (() => performance.now());

  let ready = false;
  /** the last place it was told, or said it was */
  let told = NaN;
  /** whether it's playing on its own clock, by our word or its own button */
  let itPlays = false;
  let quietUntil = 0;
  let lastSeekAt = -Infinity;
  let lastFixAt = -Infinity;
  let playSentAt = -Infinity;
  let seekTimer = 0;
  /** the playhead when last seen, and when that was */
  let prevT = tl.get().t;
  let prevAt = now();
  /** while the playhead is moved to follow it, so the move isn't sent back */
  let applying = false;
  const apply = (fn: () => void) => {
    applying = true;
    try {
      fn();
    } finally {
      applying = false;
    }
  };

  const post = (cmd: "play" | "pause" | "seek", t?: number) => {
    const w = o.target();
    if (!w) return;
    w.postMessage(t == null ? { type: "outside-replay", cmd } : { type: "outside-replay", cmd, t }, origin);
    quietUntil = now() + ECHO_MS;
    if (cmd === "play") playSentAt = now();
  };
  const seek = (t: number) => {
    post("seek", t);
    told = t;
    lastSeekAt = now();
  };
  const seekSoon = () => {
    if (seekTimer) return;
    const wait = lastSeekAt + SEEK_EVERY_MS - now();
    if (wait <= 0) return void seek(tl.get().t);
    seekTimer = window.setTimeout(() => {
      seekTimer = 0;
      const t = tl.get().t;
      if (ready && !following() && Math.abs(t - told) > 0.01) seek(t);
    }, wait);
  };
  const following = () => {
    const s = tl.get();
    return s.playing && s.rate === 1;
  };
  /**
   * Where the playhead is by the clock. While it plays, the store moves once a frame, and a frame can come late (a
   * heavy one next door): the store's t can be a stale one, and the next frame's step a long one, neither a jump.
   */
  const playhead = () => {
    const s = tl.get();
    return s.playing ? prevT + ((now() - prevAt) / tl.unitMs) * s.rate : s.t;
  };

  const sync = () => {
    const s = tl.get();
    const jumped = Math.abs(s.t - playhead()) > 0.5;
    prevT = s.t;
    prevAt = now();
    if (!ready || applying) return;
    const follow = following();
    if (follow !== itPlays) {
      if (follow) {
        // (no jump when it's already there: a jump costs it a heavy frame)
        if (!(Math.abs(s.t - told) <= 0.05)) seek(s.t);
        post("play");
      } else post("pause");
      itPlays = follow;
      if (!follow && Math.abs(s.t - told) > 0.01) seek(s.t);
      return;
    }
    if (follow) {
      // (a click on the timeline while both play: it jumps too, not waiting to be found adrift)
      if (jumped) seek(s.t);
      return;
    }
    if (Math.abs(s.t - told) > 0.01) seekSoon();
  };

  const onMessage = (e: MessageEvent) => {
    const w = o.target();
    if (!w || e.source !== w || e.origin !== origin) return;
    const d = e.data as Partial<ReplayMessage> | null;
    if (!d || d.type !== "outside-replay" || typeof d.event !== "string") return;
    if (d.event === "ready") {
      ready = true;
      clearTimeout(patience);
      o.onStatus?.("ready");
      told = NaN;
      itPlays = false;
      seek(tl.get().t);
      if (following()) {
        post("play");
        itPlays = true;
      }
      return;
    }
    if (d.event === "escape") return void o.onEscape?.();
    if (!ready || typeof d.t !== "number" || !Number.isFinite(d.t)) return;
    const at = d.t;
    // ("ended" needs nothing: Debrief's own clock stops on the same tick, and its pause is sent then)
    if (d.event !== "tick") return;
    const s = tl.get();
    const echo = now() < quietUntil;
    if (itPlays) {
      // (seeks don't stop it playing, so a pause can only be its own button, or a tick that crossed our play)
      if (!d.playing && now() - playSentAt > PLAY_CROSSING_MS) {
        // paused with its own button: so is Debrief, where it stopped
        itPlays = false;
        told = at;
        apply(() => {
          tl.pause();
          tl.seek(at);
        });
      } else if (following() && Math.abs(at - playhead()) > DRIFT_TICKS && !echo && now() - lastFixAt > SETTLE_MS) {
        lastFixAt = now();
        seek(playhead());
      }
      return;
    }
    if (echo) return;
    if (d.playing && !s.playing) {
      // played with its own button: Debrief plays along, from its tick, at 1×
      told = at;
      itPlays = true;
      apply(() => {
        tl.set({ rate: 1, t: at });
        tl.play();
      });
    } else if (!d.playing && Math.abs(at - s.t) > 0.05) {
      // its trace dragged, or a key pressed inside it: the playhead goes there
      told = at;
      apply(() => {
        tl.seek(at);
        tl.reveal(at);
      });
    }
  };

  o.onStatus?.("opening");
  const patience = window.setTimeout(() => {
    if (!ready) o.onStatus?.("slow");
  }, o.patienceMs ?? 25000);
  host.addEventListener("message", onMessage as EventListener);
  const unsubscribe = tl.subscribe(sync);
  return () => {
    unsubscribe();
    host.removeEventListener("message", onMessage as EventListener);
    clearTimeout(patience);
    clearTimeout(seekTimer);
  };
}
