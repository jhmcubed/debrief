import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { COLORS, FONT, type Lane, type LaneView } from "./lanes";
import type { Timeline as TL } from "./store";

export interface TimelineProps {
  tl: TL;
  lanes: Lane[];
  /** a time as the ruler and the readout write it */
  format(t: number): string;
  /** the readout's first line for a time (e.g. "tick 120 · 1:12.00"); defaults to format(t) */
  title?(t: number): string;
  label?: string;
}

const RULER = 24;
const LABELS = 116;

/** A canvas the size of its box at the device's pixel ratio, drawn by `draw` whenever asked. */
function useCanvas(width: number, height: number) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = Math.max(1, Math.round(width * dpr));
    c.height = Math.max(1, Math.round(height * dpr));
    c.style.width = width + "px";
    c.style.height = height + "px";
  }, [width, height, dpr]);
  return { ref, dpr };
}

function viewOf(tl: TL, w: number, h: number, dpr: number): LaneView {
  const { from, to } = tl.get();
  const span = Math.max(1e-9, to - from);
  return { from, to, w, h, dpr, upp: span / Math.max(1, w), x: (t: number) => ((t - from) / span) * w };
}

/** One lane's canvas: redrawn when the view moves or the size changes, never by React for the playhead. */
function LaneCanvas({ tl, lane, width }: { tl: TL; lane: Lane; width: number }) {
  const { ref, dpr } = useCanvas(width, lane.height);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    let drawn = "";
    const draw = () => {
      const { from, to } = tl.get();
      const key = `${from}|${to}|${width}|${dpr}`;
      if (key === drawn) return;
      drawn = key;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, lane.height);
      lane.draw(ctx, viewOf(tl, width, lane.height, dpr));
    };
    draw();
    return tl.subscribe(draw);
  }, [tl, lane, width, dpr, ref]);
  return <canvas ref={ref} className="tl-lane" data-lane={lane.id} />;
}

/** The ruler: nice steps for the zoom, labelled by `format`. */
function Ruler({ tl, width, format }: { tl: TL; width: number; format: (t: number) => string }) {
  const { ref, dpr } = useCanvas(width, RULER);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    let drawn = "";
    const draw = () => {
      const { from, to } = tl.get();
      const key = `${from}|${to}|${width}`;
      if (key === drawn) return;
      drawn = key;
      const v = viewOf(tl, width, RULER, dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, RULER);
      ctx.font = FONT;
      ctx.textBaseline = "top";
      const step = niceStep((to - from) / Math.max(1, width / 90));
      for (let t = Math.ceil(from / step) * step; t <= to; t += step) {
        const x = Math.round(v.x(t));
        ctx.fillStyle = COLORS.rule;
        ctx.fillRect(x, RULER - 8, 1, 8);
        ctx.fillStyle = COLORS.dim;
        ctx.fillText(format(t), x + 3, 3);
      }
    };
    draw();
    return tl.subscribe(draw);
  }, [tl, width, dpr, format, ref]);
  return <canvas ref={ref} className="tl-ruler" aria-hidden="true" />;
}

/** 1, 2, 5, 10, 25, 50, 100 … units: the step whose labels sit about 90 px apart. */
export function niceStep(raw: number): number {
  const steps = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
  return steps.find((s) => s >= raw) ?? steps[steps.length - 1];
}

/**
 * A timeline: the ruler, a label column and the lanes, with one overlay for the playhead, the pointer and the
 * selection. Click or drag to move the playhead, shift-drag to select a stretch, the wheel to zoom (shift: to pan).
 */
export function Timeline({ tl, lanes, format, title, label = "timeline" }: TimelineProps) {
  const box = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const total = lanes.reduce((h, l) => h + l.height, 0);
  const overlay = useCanvas(width, total + RULER);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(200, Math.floor(el.clientWidth - LABELS)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // the overlay: playhead, hover line, selection (the only thing redrawn while playing)
  useEffect(() => {
    const ctx = overlay.ref.current?.getContext("2d");
    if (!ctx) return;
    const H = total + RULER;
    const dpr = overlay.dpr;
    const draw = () => {
      const s = tl.get();
      const v = viewOf(tl, width, H, dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, H);
      if (s.sel) {
        const a = v.x(Math.min(...s.sel)),
          b = v.x(Math.max(...s.sel) + 1);
        ctx.fillStyle = "rgba(4,148,170,0.18)";
        ctx.fillRect(a, 0, b - a, H);
      }
      if (s.hover != null) {
        ctx.fillStyle = "rgba(255,255,255,0.35)";
        ctx.fillRect(Math.round(v.x(Math.floor(s.hover))), RULER, 1, H - RULER);
      }
      const x = Math.round(v.x(s.t));
      if (x >= -2 && x <= width + 2) {
        ctx.fillStyle = COLORS.lime;
        ctx.fillRect(x - 1, 0, 2, H);
        ctx.beginPath();
        ctx.moveTo(x - 6, 0);
        ctx.lineTo(x + 6, 0);
        ctx.lineTo(x, 8);
        ctx.fill();
      }
    };
    draw();
    return tl.subscribe(draw);
  }, [tl, width, total, overlay.dpr, overlay.ref]);

  // the readout under the pointer: written straight into its box, no render
  useEffect(() => {
    const el = tip.current;
    if (!el) return;
    return tl.subscribe(() => {
      const h = tl.get().hover;
      if (h == null) {
        el.hidden = true;
        return;
      }
      const t = Math.floor(h);
      const lines = [title ? title(t) : format(t)];
      for (const l of lanes) {
        const d = l.describe?.(t);
        if (d) lines.push(`${l.label}: ${d}`);
      }
      el.textContent = lines.join("\n");
      el.hidden = false;
    });
  }, [tl, lanes, format, title]);

  // pointer: seek, scrub, select, hover; wheel: zoom and pan
  useEffect(() => {
    const el = overlay.ref.current;
    if (!el) return;
    const tAt = (clientX: number) => {
      const r = el.getBoundingClientRect();
      const { from, to } = tl.get();
      return from + ((clientX - r.left) / Math.max(1, r.width)) * (to - from);
    };
    let drag: null | { kind: "seek" } | { kind: "select"; a: number } = null;
    // where the pointer is while it's over the lanes: when the view moves under a still pointer (a key, playback
    // keeping the playhead in view, a zoom), the readout follows the tick now under it, not the one it was over
    let px: number | null = null;
    let seen = tl.get();
    const follow = tl.subscribe(() => {
      const s = tl.get();
      const moved = s.from !== seen.from || s.to !== seen.to;
      seen = s;
      if (!moved || px == null || s.hover == null) return;
      const t = tAt(px);
      if (t !== s.hover) tl.set({ hover: t });
    });
    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      const t = tAt(e.clientX);
      if (e.shiftKey) {
        drag = { kind: "select", a: Math.floor(t) };
        tl.set({ sel: [Math.floor(t), Math.floor(t)] });
      } else {
        drag = { kind: "seek" };
        if (tl.get().playing) tl.pause();
        tl.set({ sel: null });
        tl.seek(Math.round(t));
      }
    };
    const move = (e: PointerEvent) => {
      px = e.clientX;
      const t = tAt(e.clientX);
      if (drag?.kind === "seek") tl.set({ t: Math.round(t), hover: t });
      else if (drag?.kind === "select") tl.set({ sel: [drag.a, Math.floor(t)], hover: t });
      else tl.set({ hover: t });
      const r = box.current?.getBoundingClientRect();
      if (tip.current && r) {
        const x = e.clientX - r.left + 14;
        tip.current.style.left = Math.min(x, r.width - 260) + "px";
        tip.current.style.top = e.clientY - r.top + 14 + "px";
      }
    };
    const up = (e: PointerEvent) => {
      if (drag?.kind === "select") {
        const sel = tl.get().sel;
        if (sel && sel[0] === sel[1]) tl.set({ sel: null });
      }
      drag = null;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    };
    const leave = () => {
      if (drag) return;
      px = null;
      tl.set({ hover: null });
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { from, to } = tl.get();
      const span = to - from;
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        const d = e.shiftKey ? e.deltaY : e.deltaX;
        tl.pan((d / Math.max(1, width)) * span);
      } else {
        tl.zoom(Math.pow(1.0015, e.deltaY), tAt(e.clientX));
      }
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      follow();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("wheel", wheel);
    };
  }, [tl, width, overlay.ref]);

  return (
    <div className="tl" ref={box} role="group" aria-label={label}>
      <div className="tl-grid" style={{ gridTemplateColumns: `${LABELS}px ${width}px` }}>
        <div className="tl-corner" />
        <Ruler tl={tl} width={width} format={format} />
        <div className="tl-labels">
          {lanes.map((l) => (
            <div key={l.id} className="tl-label" style={{ height: l.height }} title={l.label}>
              {l.label}
            </div>
          ))}
        </div>
        <div className="tl-tracks">
          {lanes.map((l) => (
            <LaneCanvas key={l.id} tl={tl} lane={l} width={width} />
          ))}
        </div>
      </div>
      <canvas ref={overlay.ref} className="tl-overlay" style={{ left: LABELS }} />
      <div ref={tip} className="tl-tip" hidden />
    </div>
  );
}
