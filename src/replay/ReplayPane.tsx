import { useEffect, useRef, useState } from "react";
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
        <div className="replay-stage">
          <iframe ref={frame} src={src} title="the fight in 3D, on outside.wiki" allow="fullscreen; autoplay" />
        </div>
      ) : (
        <p className="note">
          outside.wiki can't show this fight in 3D: the relay doesn't have it for everyone (it keeps a fight 30 days unless it's kept, and a private one
          only for its own player). Debrief is reading its own copy.
        </p>
      )}
    </section>
  );
}
