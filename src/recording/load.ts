import type { Fight } from "./fight";
import { parseStream, type Progress } from "./parse";
import type { WorkerOut } from "./parse.worker";

export class LoadError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export interface Loaded {
  fight: Fight;
  /** how long the fetch and the parse took, in ms */
  ms: number;
}

/**
 * Fetches and reads a recording in a Web Worker, so the page never stalls on a long raid; where there's no Worker (the
 * tests, an old browser) it's read on this thread instead, the same code.
 */
export function loadFight(href: string, onProgress?: (p: Progress) => void, signal?: AbortSignal): Promise<Loaded> {
  // (a worker reads a relative address against its own script's, not the page's: the site's own copies need the page's)
  const url = new URL(href, document.baseURI).href;
  if (typeof Worker === "undefined") return loadHere(url, onProgress);
  return new Promise<Loaded>((resolve, reject) => {
    const w = new Worker(new URL("./parse.worker.ts", import.meta.url), { type: "module" });
    const stop = () => w.terminate();
    signal?.addEventListener("abort", () => {
      stop();
      reject(new DOMException("aborted", "AbortError"));
    });
    w.onmessage = (e: MessageEvent<WorkerOut>) => {
      const d = e.data;
      if (d.kind === "progress") onProgress?.(d);
      else if (d.kind === "done") {
        stop();
        resolve({ fight: d.fight, ms: d.ms });
      } else {
        stop();
        reject(new LoadError(d.message, d.status));
      }
    };
    w.onerror = (e) => {
      stop();
      reject(new LoadError(e.message || "the reader stopped"));
    };
    w.postMessage({ url });
  });
}

async function loadHere(url: string, onProgress?: (p: Progress) => void): Promise<Loaded> {
  const started = performance.now();
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new LoadError(`the recording didn't come (${r.status})`, r.status);
  const fight = await parseStream(r.body, { total: Number(r.headers.get("content-length")) || null, onProgress });
  return { fight, ms: performance.now() - started };
}
