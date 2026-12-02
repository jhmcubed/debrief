import type { Lane, LaneView } from "./lanes";

/**
 * One clock read through another: a lane made on its own time, drawn on the timeline's. `toOwn` takes the timeline's
 * time to the lane's, `toShown` back; both must only go forward (a stretch can be squeezed or drawn out, never folded).
 * The lane draws as it always does, given a view whose x() is the timeline's place for each of its own units.
 */
export interface Warp {
  toOwn(t: number): number;
  toShown(t: number): number;
}

export function warpLane(lane: Lane, warp: Warp, o: { id?: string; label?: string } = {}): Lane {
  return {
    id: o.id ?? lane.id,
    label: o.label ?? lane.label,
    height: lane.height,
    draw(ctx, v) {
      const from = warp.toOwn(v.from),
        to = warp.toOwn(v.to);
      const own: LaneView = { ...v, from, to, x: (t) => v.x(warp.toShown(t)), upp: (to - from) / Math.max(1, v.w) };
      lane.draw(ctx, own);
    },
    describe: lane.describe ? (t) => lane.describe!(warp.toOwn(t)) : undefined,
  };
}
