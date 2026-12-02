import { useSyncExternalStore } from "react";

/**
 * The timeline's one store: where the playhead is, whether it plays and how fast, what stretch is in view, what's
 * hovered and what's selected. It knows nothing about what's on the timeline (game ticks here; bars and beats in Open
 * transmission): a time is a number of `units`, and a unit lasts `unitMs` when playing.
 *
 * Components read slices of it through useTimeline(store, selector) and re-render only when their slice changes; the
 * canvases (lanes, playhead) subscribe directly and redraw without React at all.
 */
export interface TimelineState {
  /** the playhead, in units (fractional while playing) */
  t: number;
  playing: boolean;
  /** playback speed: 0.25 .. 4 */
  rate: number;
  /** the stretch in view, in units */
  from: number;
  to: number;
  /** the time under the pointer, or null */
  hover: number | null;
  /** a selected stretch, or null */
  sel: [number, number] | null;
}

export interface Timeline {
  readonly length: number;
  readonly unitMs: number;
  get(): TimelineState;
  set(patch: Partial<TimelineState> | ((s: TimelineState) => Partial<TimelineState>)): void;
  subscribe(fn: () => void): () => void;
  /** the playhead moved by a person (a click, a key): stops nothing, just jumps */
  seek(t: number): void;
  play(): void;
  pause(): void;
  toggle(): void;
  /** zoom by `factor` (< 1 in, > 1 out) around time `at` (default: the playhead) */
  zoom(factor: number, at?: number): void;
  /** move the view by `units` */
  pan(units: number): void;
  /** bring time t into view, keeping the zoom */
  reveal(t: number): void;
  dispose(): void;
}

export const RATES = [0.25, 0.5, 1, 2, 4];
const MIN_SPAN = 8;

export function createTimeline(length: number, opts: { unitMs?: number; t?: number; from?: number; to?: number; rate?: number } = {}): Timeline {
  const end = Math.max(1, length);
  const clampT = (t: number) => Math.max(0, Math.min(end, t));
  let state: TimelineState = {
    t: clampT(opts.t ?? 0),
    playing: false,
    rate: opts.rate ?? 1,
    from: 0,
    to: end,
    hover: null,
    sel: null,
  };
  const fit = (from: number, to: number): [number, number] => {
    let span = Math.max(MIN_SPAN, Math.min(end, to - from));
    if (!Number.isFinite(span)) span = end;
    let a = from;
    if (a < 0) a = 0;
    if (a + span > end) a = end - span;
    return [Math.max(0, a), Math.max(0, a) + span];
  };
  if (opts.from != null && opts.to != null) [state.from, state.to] = fit(opts.from, opts.to);
  const subs = new Set<() => void>();
  const emit = () => subs.forEach((fn) => fn());
  let raf = 0;
  let last = -1;
  const unitMs = opts.unitMs ?? 600;

  const set: Timeline["set"] = (patch) => {
    const p = typeof patch === "function" ? patch(state) : patch;
    const next = { ...state, ...p };
    if (p.t != null) next.t = clampT(p.t);
    if (p.from != null || p.to != null) [next.from, next.to] = fit(next.from, next.to);
    state = next;
    emit();
  };

  const frame = (now: number) => {
    if (!state.playing) return;
    const dt = last >= 0 ? now - last : 0;
    last = now;
    const t = state.t + (dt / unitMs) * state.rate;
    if (t >= end) {
      set({ t: end, playing: false });
      return;
    }
    // (follow the playhead: once it passes the view's right edge, the view turns a page)
    const span = state.to - state.from;
    if (t > state.to - span * 0.05) set({ t, from: t - span * 0.1, to: t - span * 0.1 + span });
    else set({ t });
    raf = requestAnimationFrame(frame);
  };

  const tl: Timeline = {
    length: end,
    unitMs,
    get: () => state,
    set,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    seek(t) {
      set({ t });
    },
    play() {
      if (state.playing) return;
      if (state.t >= end) state = { ...state, t: 0 };
      last = -1;
      set({ playing: true });
      raf = requestAnimationFrame(frame);
    },
    pause() {
      cancelAnimationFrame(raf);
      set({ playing: false, t: Math.round(state.t) });
    },
    toggle() {
      if (state.playing) tl.pause();
      else tl.play();
    },
    zoom(factor, at) {
      const { from, to, t } = state;
      const pivot = at ?? (t >= from && t <= to ? t : (from + to) / 2);
      const span = Math.max(MIN_SPAN, Math.min(end, (to - from) * factor));
      const k = (pivot - from) / Math.max(1e-9, to - from);
      set({ from: pivot - span * k, to: pivot - span * k + span });
    },
    pan(units) {
      set({ from: state.from + units, to: state.to + units });
    },
    reveal(t) {
      const { from, to } = state;
      if (t >= from && t <= to) return;
      const span = to - from;
      set({ from: t - span / 2, to: t + span / 2 });
    },
    dispose() {
      cancelAnimationFrame(raf);
      subs.clear();
    },
  };
  return tl;
}

/** A slice of the timeline's state, re-rendering only when it changes (compare with Object.is). */
export function useTimeline<T>(tl: Timeline, select: (s: TimelineState) => T): T {
  return useSyncExternalStore(
    tl.subscribe,
    () => select(tl.get()),
    () => select(tl.get()),
  );
}
