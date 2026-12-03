import { useEffect } from "react";
import { RATES, type Timeline } from "./store";

export type KeyMap = Record<string, (e: KeyboardEvent) => void>;

/**
 * The timeline's keys, page-wide while it's shown (but not while typing in a field): space plays, arrows step (shift:
 * ten), + and − zoom, [ and ] change speed, Home and End go to the ends, 0 shows it all. `extra` adds a view's own.
 */
export function useTimelineKeys(tl: Timeline | null, extra: KeyMap = {}): void {
  useEffect(() => {
    if (!tl) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const s = tl.get();
      const step = e.shiftKey ? 10 : 1;
      const own = extra[e.key];
      if (own) {
        e.preventDefault();
        own(e);
        return;
      }
      switch (e.key) {
        case " ":
          e.preventDefault();
          tl.toggle();
          break;
        case "ArrowRight":
          e.preventDefault();
          if (s.playing) tl.pause();
          tl.seek(Math.floor(tl.get().t) + step);
          tl.reveal(tl.get().t);
          break;
        case "ArrowLeft":
          e.preventDefault();
          if (s.playing) tl.pause();
          tl.seek(Math.ceil(tl.get().t) - step);
          tl.reveal(tl.get().t);
          break;
        case "+":
        case "=":
          tl.zoom(0.7);
          break;
        case "-":
        case "_":
          tl.zoom(1 / 0.7);
          break;
        case "]":
          tl.set({ rate: RATES[Math.min(RATES.length - 1, RATES.indexOf(s.rate) + 1)] ?? 1 });
          break;
        case "[":
          tl.set({ rate: RATES[Math.max(0, RATES.indexOf(s.rate) - 1)] ?? 1 });
          break;
        case "Home":
          e.preventDefault();
          tl.seek(0);
          tl.reveal(0);
          break;
        case "End":
          e.preventDefault();
          tl.seek(tl.length);
          tl.reveal(tl.length);
          break;
        case "0":
          tl.set({ from: 0, to: tl.length });
          break;
        default:
          return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tl, extra]);
}
