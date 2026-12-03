import { useEffect, useMemo, useRef, useState } from "react";
import { animColors, animCounts, leaders, type Across, type Heat, type TrendPoint } from "../analysis/many";
import { COLORS } from "@jhmcubed/timeline/lanes";

/** "1:10" or "48.6": seconds as the game writes them, to a tenth under a minute. */
const short = (sec: number) => (sec < 60 ? sec.toFixed(1) : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`);
const day = (at: number) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** A box's width in css pixels, kept up to date, so a chart draws a pixel a unit and its text never shrinks. */
function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    // (its content box: a look may pad the figure)
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width)) || fallback));
    ro.observe(el);
    return () => ro.disconnect();
  }, [fallback]);
  return [ref, w] as const;
}

// ---- the trend: one page's times over the weeks

const H = 220,
  L = 44,
  R = 12,
  T = 12,
  B = 26;

/**
 * Kill times in the order they happened (kills come in bursts, so they're spaced evenly rather than by date): each a dot,
 * the quickest recorded so far as a step line, the game's own PB dashed.
 */
export function TrendChart({ points, label, open }: { points: TrendPoint[]; label: string; open(id: string): void }) {
  const [hover, setHover] = useState<number | null>(null);
  const [box, W] = useWidth<HTMLDivElement>(640);
  const g = useMemo(() => {
    const t0 = points[0].at,
      t1 = points[points.length - 1].at;
    const n = points.length;
    const lo = Math.min(...points.map((p) => Math.min(p.sec, p.pb ?? Infinity))),
      hi = Math.max(...points.map((p) => p.sec));
    const pad = Math.max(2, (hi - lo) * 0.08);
    const y0 = Math.max(0, lo - pad),
      y1 = hi + pad;
    const x = (i: number) => L + 8 + (n === 1 ? 0.5 : i / (n - 1)) * (W - L - R - 16);
    const y = (sec: number) => T + (1 - (sec - y0) / (y1 - y0)) * (H - T - B);
    const step = niceSeconds((y1 - y0) / 4);
    const ticks: number[] = [];
    for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) ticks.push(v);
    return { x, y, ticks, t0, t1 };
  }, [points, W]);
  // (the step line runs on to the next kill's x before stepping)
  const bestPath = points
    .map((p, i) => {
      const X = g.x(i).toFixed(1),
        Y = g.y(p.best).toFixed(1);
      return i ? `H${X} V${Y}` : `M${X} ${Y}`;
    })
    .join(" ");
  const withPb = points.filter((p) => p.pb != null);
  let pbPath = "";
  points.forEach((p, i) => {
    if (p.pb != null) pbPath += `${pbPath ? " L" : "M"}${g.x(i).toFixed(1)} ${g.y(p.pb).toFixed(1)}`;
  });
  const h = hover != null ? points[hover] : null;
  return (
    <figure className="chart trend">
      <figcaption>
        <span className="dim">{label}, oldest first · lower is quicker</span>
        <span className="legend" aria-hidden="true">
          <span className="key-dot" /> a kill <span className="key-line" /> quickest recorded so far {withPb.length ? <span className="key-dash" /> : null}
          {withPb.length ? " the game's PB then" : ""}
        </span>
      </figcaption>
      <div className="chart-box" ref={box}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${points.length} kills, quickest ${short(Math.min(...points.map((p) => p.sec)))} s`}>
          {g.ticks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={g.y(v)} y2={g.y(v)} className="grid" />
              <text x={L - 6} y={g.y(v) + 4} className="axis" textAnchor="end">
                {short(v)}
              </text>
            </g>
          ))}
          <text x={L} y={H - 6} className="axis">
            {`kill 1, ${day(g.t0)}`}
          </text>
          <text x={W - R} y={H - 6} className="axis" textAnchor="end">
            {`kill ${points.length}, ${day(g.t1)}`}
          </text>
          {pbPath ? <path d={pbPath} className="pb-line" /> : null}
          {(() => {
            // (the PB line's own label, at its last point: it's the one line the axis may not reach)
            const last = [...points].reverse().find((p) => p.pb != null);
            const i = last ? points.lastIndexOf(last) : -1;
            return last ? (
              <text x={g.x(i)} y={g.y(last.pb!) - 6} className="axis" textAnchor="end">
                {`the game's PB, ${short(last.pb!)}`}
              </text>
            ) : null;
          })()}
          <path d={bestPath} className="best-line" />
          {points.map((p, i) => (
            <g key={i}>
              <circle cx={g.x(i)} cy={g.y(p.sec)} r={4} className={"kill-dot" + (p.record ? " record" : "") + (hover === i ? " on" : "")} />
              <circle
                cx={g.x(i)}
                cy={g.y(p.sec)}
                r={11}
                className={"hit" + (p.open ? " can-open" : "")}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover((x) => (x === i ? null : x))}
                onClick={() => p.open && p.id && open(p.id)}
              >
                <title>{`${day(p.at)}: ${p.time}${p.record ? " (a new quickest)" : ""}`}</title>
              </circle>
            </g>
          ))}
        </svg>
        {h ? (
          <div className="chart-tip" style={{ left: `${(g.x(hover!) / W) * 100}%`, top: `${(g.y(h.sec) / H) * 100}%` }}>
            <b>{h.time}</b> <span className="dim">{day(h.at)}</span>
            <br />
            {h.record ? <span className="lime">a new quickest</span> : <span className="dim">quickest so far {short(h.best)} s</span>}
            {h.pb != null ? <span className="dim"> · PB then {short(h.pb)}</span> : null}
            {h.open ? (
              <>
                <br />
                <span className="dim">click to study it</span>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </figure>
  );
}

function niceSeconds(raw: number): number {
  for (const s of [1, 2, 5, 10, 15, 30, 60, 120, 300, 600]) if (s >= raw) return s;
  return 900;
}

// ---- the heatmap: where a player stood, over many kills

/** Ticks stood on each tile, over every kill, around where the boss was first seen: one hue, brighter for more. */
export function Heatmap({ heat, label }: { heat: Heat; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; n: number } | null>(null);
  const side = heat.hi - heat.lo + 1;
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const draw = () => {
      const css = canvas.clientWidth || 300;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(css * dpr);
      canvas.height = Math.round(css * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, css, css);
      const cell = css / side;
      // (a square root, so a tile stood on now and then still shows beside the one stood on all fight)
      for (let i = 0; i < heat.ticks.length; i++) {
        const n = heat.ticks[i];
        if (!n) continue;
        ctx.globalAlpha = 0.14 + 0.86 * Math.sqrt(n / heat.max);
        ctx.fillStyle = COLORS.lime;
        ctx.fillRect((i % side) * cell, Math.floor(i / side) * cell, Math.max(1, cell - 0.5), Math.max(1, cell - 0.5));
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = COLORS.rule;
      ctx.lineWidth = 1;
      for (let k = Math.ceil(heat.lo / 5) * 5; k <= heat.hi; k += 5) {
        const p = (k - heat.lo + 0.5) * cell;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, css);
        ctx.moveTo(0, (heat.hi - k + 0.5) * cell);
        ctx.lineTo(css, (heat.hi - k + 0.5) * cell);
        ctx.stroke();
      }
      // where the boss was first seen
      ctx.strokeStyle = COLORS.pink;
      ctx.setLineDash([3, 2]);
      ctx.lineWidth = 1.5;
      ctx.strokeRect((0 - heat.lo - 1) * cell, (heat.hi - 0 - 1) * cell, 3 * cell, 3 * cell);
      ctx.setLineDash([]);
    };
    draw();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(draw) : null;
    ro?.observe(canvas);
    return () => ro?.disconnect();
  }, [heat, side]);
  const move = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const cx = Math.floor(((e.clientX - r.left) / r.width) * side),
      cy = Math.floor(((e.clientY - r.top) / r.height) * side);
    if (cx < 0 || cy < 0 || cx >= side || cy >= side) return setAt(null);
    setAt({ x: cx + heat.lo, y: heat.hi - cy, n: heat.ticks[cy * side + cx] });
  };
  return (
    <figure className="chart heat">
      <figcaption className="dim">where they stood · north up</figcaption>
      <canvas ref={ref} className="heat-map" role="img" aria-label={label} onMouseMove={move} onMouseLeave={() => setAt(null)} />
      <p className="note heat-readout" aria-live="off">
        {at ? (
          <>
            {`${at.x >= 0 ? "+" : ""}${at.x}, ${at.y >= 0 ? "+" : ""}${at.y} from the boss: `}
            {at.n ? `${at.n} tick${at.n === 1 ? "" : "s"} (${(at.n * 0.6).toFixed(1)} s) over ${heat.kills} kills` : "never stood on"}
          </>
        ) : (
          <>
            <span className="heat-scale" aria-hidden="true" /> fewer ticks → more, over {heat.kills} kills · the pink square is where the boss was
            first seen
          </>
        )}
      </p>
    </figure>
  );
}

// ---- the timings: each stretch, kill by kill

/** A stretch's leading animations get a colour each (checked for colour blindness on this surface; many.ts's animColors
 * keeps an animation's colour the same in every stretch it leads); the rest grey. */
const ANIM_COLORS = ["#e8509e", "#c98a00", "#2f9fdb"];
const OTHER = "rgba(255,255,255,0.45)";

const TL = 92,
  TR = 56,
  ROW = 22;

/**
 * How long each stretch took in every kill (a dot each, the median a bar), and for the one chosen, what the boss did
 * from the moment it began, kill by kill, quickest first.
 */
export function Timings({ a, name }: { a: Across; name: string }) {
  const [box, TW] = useWidth<HTMLElement>(640);
  const segs = a.segments;
  const maxTicks = Math.max(1, ...segs.flatMap((g) => g.kills.map((k) => k.ticks)));
  const x = (ticks: number) => TL + (ticks / maxTicks) * (TW - TL - TR);
  const spread = (g: (typeof segs)[number]) => {
    const t = g.kills.map((k) => k.ticks);
    return Math.max(...t) - Math.min(...t);
  };
  const [chosen, setChosen] = useState(() => segs.reduce((m, g) => (spread(g) > spread(m) ? g : m), segs[0]).name);
  const colors = useMemo(() => animColors(segs, ANIM_COLORS.length), [segs]);
  const median = (xs: number[]) => {
    const s = [...xs].sort((p, q) => p - q);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  };
  const g = segs.find((s) => s.name === chosen) ?? segs[0];
  const kills = [...g.kills].sort((p, q) => p.ticks - q.ticks);
  // (this stretch's own leaders in their colours, everything else it did grey: the key is only what's drawn)
  const colorOf = useMemo(() => {
    const lead = leaders(g, colors.overall, ANIM_COLORS.length).filter((l) => colors.slot.has(l.anim));
    const m = new Map(lead.map((l) => [l.anim, ANIM_COLORS[colors.slot.get(l.anim)!]]));
    const rest = [...animCounts(g).keys()].some((anim) => !m.has(anim));
    return { of: (anim: number) => m.get(anim) ?? OTHER, lead, rest };
  }, [g, colors]);
  const KR = 9;
  return (
    <figure className="chart timings" ref={box}>
      <figcaption className="dim">each stretch, kill by kill · a dot a kill, the bar the median · pick one to see what {name} did in it</figcaption>
      <svg width={TW} height={segs.length * ROW + 18} viewBox={`0 0 ${TW} ${segs.length * ROW + 18}`} role="img" aria-label={`how long each stretch of ${name} took, over ${a.kills.length} kills`}>
        {segs.map((s, i) => {
          const y = i * ROW + ROW / 2;
          const med = median(s.kills.map((k) => k.ticks));
          return (
            <g key={s.name} className={"seg" + (s.name === g.name ? " on" : "")} onClick={() => setChosen(s.name)}>
              <rect x={0} y={i * ROW} width={TW} height={ROW} className="seg-hit" />
              <text x={TL - 8} y={y + 4} textAnchor="end" className="seg-name">
                {s.name}
              </text>
              <line x1={TL} x2={TW - TR} y1={y} y2={y} className="grid" />
              {s.kills.map((k) => (
                <circle key={k.i} cx={x(k.ticks)} cy={y} r={4} className="kill-dot">
                  <title>{`${s.name}: ${(k.ticks * 0.6).toFixed(1)} s`}</title>
                </circle>
              ))}
              <line x1={x(med)} x2={x(med)} y1={y - 7} y2={y + 7} className="median" />
              <text x={TW - TR + 6} y={y + 4} className="axis">
                {(med * 0.6).toFixed(1)} s
              </text>
            </g>
          );
        })}
        <text x={TL} y={segs.length * ROW + 14} className="axis">
          0
        </text>
        <text x={TW - TR} y={segs.length * ROW + 14} className="axis" textAnchor="end">
          {(maxTicks * 0.6).toFixed(0)} s
        </text>
      </svg>
      <div className="seg-picks" role="group" aria-label="stretch">
        {segs.map((s) => (
          <button key={s.name} className={"chip" + (s.name === g.name ? " on" : "")} aria-pressed={s.name === g.name} onClick={() => setChosen(s.name)}>
            {s.name}
          </button>
        ))}
      </div>
      <p className="note">
        what {name} did in <b className="lime">{g.name}</b>, from the moment it began, each kill a line (quickest first):{" "}
        {colorOf.lead.map(({ anim, n }) => (
          <span key={anim} className="anim-key">
            <span className="swatch" style={{ background: colorOf.of(anim) }} /> animation {anim} <span className="dim">({n}×)</span>
          </span>
        ))}
        {colorOf.rest ? (
          <span className="anim-key">
            <span className="swatch" style={{ background: OTHER }} /> {colorOf.lead.length ? "the rest" : "its animations"}
          </span>
        ) : null}
        {!colorOf.lead.length && !colorOf.rest ? <span className="dim">no animations of {name}'s recorded in it</span> : null}
      </p>
      <svg width={TW} height={kills.length * KR + 18} viewBox={`0 0 ${TW} ${kills.length * KR + 18}`} role="img" aria-label={`what ${name} did in ${g.name}, in ${kills.length} kills`}>
        {kills.map((k, j) => {
          const y = j * KR + KR / 2;
          return (
            <g key={k.i}>
              <line x1={TL} x2={x(k.ticks)} y1={y} y2={y} className="kill-line" />
              <text x={TL - 8} y={y + 3} textAnchor="end" className="axis small">
                {(k.ticks * 0.6).toFixed(1)}
              </text>
              {k.anims.map((an, n) => (
                <rect key={n} x={x(an.dt) - 1} y={y - 3.5} width={2.5} height={7} fill={colorOf.of(an.anim)}>
                  <title>{`animation ${an.anim}, ${(an.dt * 0.6).toFixed(1)} s in`}</title>
                </rect>
              ))}
            </g>
          );
        })}
        <text x={TL} y={kills.length * KR + 14} className="axis">
          {`0 s, as ${g.name} began`}
        </text>
        <text x={TW - TR} y={kills.length * KR + 14} className="axis" textAnchor="end">
          {(maxTicks * 0.6).toFixed(0)} s
        </text>
      </svg>
    </figure>
  );
}
