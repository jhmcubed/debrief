/// <reference lib="webworker" />
// The parse, off the page's thread: a recording is fetched and read here, and only the finished Fight goes back.
import { parseStream } from "./parse";

export type WorkerIn = { url: string };
export type WorkerOut =
  | { kind: "progress"; read: number; total: number | null; lines: number }
  | { kind: "done"; fight: import("./fight").Fight; ms: number }
  | { kind: "error"; message: string; status?: number };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const started = performance.now();
  try {
    const r = await fetch(e.data.url);
    if (!r.ok || !r.body) {
      ctx.postMessage({ kind: "error", message: `the recording didn't come (${r.status})`, status: r.status } satisfies WorkerOut);
      return;
    }
    const total = Number(r.headers.get("content-length")) || null;
    const fight = await parseStream(r.body, {
      total,
      onProgress: (p) => ctx.postMessage({ kind: "progress", ...p } satisfies WorkerOut),
    });
    // (the columns' buffers are handed over, not copied)
    const m = fight.me;
    const transfer = [m.hp, m.hpMax, m.pray, m.prayMax, m.spec, m.x, m.y, m.anim, m.animFrame, m.prayers, m.target, m.style].map((a) => a.buffer);
    for (const f of fight.foes) transfer.push(f.hp.buffer, f.x.buffer, f.y.buffer, f.anim.buffer, f.seen.buffer);
    ctx.postMessage({ kind: "done", fight, ms: performance.now() - started } satisfies WorkerOut, transfer as ArrayBuffer[]);
  } catch (err) {
    ctx.postMessage({ kind: "error", message: err instanceof Error ? err.message : String(err) } satisfies WorkerOut);
  }
};
