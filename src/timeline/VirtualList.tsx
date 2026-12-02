import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A list that draws only the rows in view (and a few either side), so a raid's thousands of log lines scroll as
 * lightly as a dozen. `follow` keeps a row in view (the playhead's), unless the person has scrolled away from it.
 */
export function VirtualList({
  count,
  rowHeight,
  height,
  render,
  follow,
  label,
}: {
  count: number;
  rowHeight: number;
  height: number;
  render(i: number): ReactNode;
  follow?: number | null;
  label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const held = useRef(0);

  useEffect(() => {
    const el = box.current;
    if (!el || follow == null || follow < 0) return;
    // (scrolled by hand in the last 2 s: leave it be)
    if (Date.now() - held.current < 2000) return;
    const y = follow * rowHeight;
    if (y < el.scrollTop || y > el.scrollTop + height - rowHeight * 2) el.scrollTop = Math.max(0, y - height / 3);
  }, [follow, rowHeight, height]);

  const first = Math.max(0, Math.floor(top / rowHeight) - 6);
  const last = Math.min(count - 1, Math.ceil((top + height) / rowHeight) + 6);
  const rows: ReactNode[] = [];
  for (let i = first; i <= last; i++) {
    rows.push(
      <div key={i} className="vl-row" role="listitem" style={{ top: i * rowHeight, height: rowHeight }}>
        {render(i)}
      </div>,
    );
  }
  return (
    <div
      ref={box}
      className="vl"
      role="list"
      aria-label={label}
      style={{ height }}
      onScroll={(e) => setTop(e.currentTarget.scrollTop)}
      onWheel={() => (held.current = Date.now())}
      onPointerDown={() => (held.current = Date.now())}
    >
      <div style={{ height: count * rowHeight, position: "relative" }}>{rows}</div>
    </div>
  );
}
