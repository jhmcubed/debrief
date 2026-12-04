import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { embedUrl } from "../relay";
import type { Timeline } from "@jhmcubed/timeline/store";
import { bridgeReplay, type ReplayStatus } from "./bridge";

export interface ReplayPaneProps {
  tl: Timeline;
  channel: string;
  id: string;
  /** whether the relay has the fight for everyone (outside.wiki can't show one it has let go, or a private one) */
  relayHasIt?: boolean;
  onClose(): void;
}

/**
 * The fight in 3D: outside.wiki's own replay in a frame, kept on the playhead by the bridge. Mounted only when it's
 * opened, since the 3D view fetches the game's files the first time (outside.wiki keeps them after).
 */
export function ReplayPane({ tl, channel, id, relayHasIt = true, onClose }: ReplayPaneProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const pane = useRef<HTMLElement>(null);
  const [status, setStatus] = useState<ReplayStatus>("opening");
  // (the tick it opens on; after that it's moved by messages, never by loading it again)
  const [src] = useState(() => embedUrl(channel, id, tl.get().t));

  useEffect(() => {
    if (!relayHasIt) return;
    return bridgeReplay({
      tl,
      target: () => frame.current?.contentWindow ?? null,
      onStatus: setStatus,
      // (Escape inside it: the page's keys work again)
      onEscape: () => pane.current?.focus(),
    });
  }, [tl, relayHasIt]);

  return (
    <section ref={pane} tabIndex={-1} className="panel replay" aria-label="the fight in 3D">
      <div className="panel-head">
        <h3>in 3D</h3>
        <span className="dim" role="status">
          {!relayHasIt
            ? ""
            : status === "ready"
              ? "outside.wiki's replay, on the playhead · esc inside it gives the keys back"
              : status === "opening"
                ? "opening the scene… the first time, outside.wiki fetches the game's files"
                : "outside.wiki hasn't opened it yet: it may not have this fight any more, or it's private"}
        </span>
        <button className="chip replay-close" onClick={onClose}>
          close
        </button>
      </div>
      {relayHasIt ? (
        <PaneHeight>
          <iframe ref={frame} src={src} title="the fight in 3D, on outside.wiki" allow="fullscreen; autoplay" />
        </PaneHeight>
      ) : (
        <p className="note">
          outside.wiki can't show this fight in 3D: the relay doesn't have it for everyone (it keeps a fight 30 days unless it's kept, and a private one
          only for its own player). Debrief is reading its own copy.
        </p>
      )}
    </section>
  );
}

/** the pane's height as it's kept in this browser: one for a wide window, one for a phone's (760 px, styles.css's break) */
const MIN_H = 160;
const narrowNow = () => typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 760px)").matches;
const heightKey = () => "debrief:replay-h:" + (narrowNow() ? "narrow" : "wide");
function readHeight(): number {
  try {
    const v = Math.round(Number(localStorage.getItem(heightKey())));
    return v >= MIN_H ? v : 0;
  } catch {
    return 0;
  }
}
function keepHeight(h: number) {
  try {
    if (h) localStorage.setItem(heightKey(), String(Math.round(h)));
    else localStorage.removeItem(heightKey());
  } catch {
    /* private mode: it lasts the visit */
  }
}

/**
 * The 3D pane's stage, its height dragged from the grip along its foot (12/04/2026; Goji Berries, watching back Colosseum
 * waves: "I just want to pull down on the window to make it taller like a browser window"). A mouse or a finger drags
 * it; ↑ ↓ once it has focus (shift: more); a double-click (or a double-tap) gives back the height it starts at. Kept in
 * this browser. The frame takes no pointer while dragging, so the drag isn't lost over it. outside.wiki's own fight
 * page has the same grip (its replay/stage-size.js).
 */
export function PaneHeight({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(readHeight);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; y: number; from: number } | null>(null);
  const lastTap = useRef(0);
  const most = () => Math.max(MIN_H * 2, Math.round((typeof window !== "undefined" ? window.innerHeight : 800) * 2));
  const clamp = (v: number) => Math.max(MIN_H, Math.min(most(), Math.round(v)));
  const now = () => h || box.current?.getBoundingClientRect().height || 0;

  useEffect(() => {
    const mq = window.matchMedia?.("(max-width: 760px)");
    if (!mq?.addEventListener) return;
    const swap = () => setH(readHeight());
    mq.addEventListener("change", swap);
    return () => mq.removeEventListener("change", swap);
  }, []);

  const fit = () => {
    setH(0);
    keepHeight(0);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    drag.current = { id: e.pointerId, y: e.clientY, from: box.current?.getBoundingClientRect().height ?? 0 };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* the move still comes while over it */
    }
    setDragging(true);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    setH(clamp(d.from + e.clientY - d.y));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d && e.pointerId === d.id) {
      drag.current = null;
      setDragging(false);
      keepHeight(clamp(d.from + e.clientY - d.y));
    }
    if (e.pointerType === "touch") {
      if (e.timeStamp - lastTap.current < 320) {
        lastTap.current = 0;
        fit();
      } else lastTap.current = e.timeStamp;
    }
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? 80 : 20;
    let next: number;
    if (e.key === "ArrowDown") next = clamp(now() + step);
    else if (e.key === "ArrowUp") next = clamp(now() - step);
    else if (e.key === "Home" || e.key === "Delete" || e.key === "Backspace") next = 0;
    else return;
    e.preventDefault();
    e.stopPropagation();
    setH(next);
    keepHeight(next);
  };

  return (
    <div ref={box} className={"replay-stage" + (dragging ? " sizing" : "")} style={h ? { height: Math.min(h, most()) } : undefined}>
      {children}
      <div
        className="replay-grip"
        role="separator"
        aria-orientation="horizontal"
        aria-label="the 3D pane's height"
        aria-valuemin={MIN_H}
        aria-valuemax={most()}
        aria-valuenow={h || undefined}
        tabIndex={0}
        title="drag to make the 3D pane taller or shorter (↑ ↓ once clicked); double-click for its first height"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={fit}
        onKeyDown={key}
      >
        <i />
      </div>
    </div>
  );
}
