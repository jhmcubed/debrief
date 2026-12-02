// Debrief's speed in a real browser: headless Chrome or Edge, driven over the DevTools protocol. No dependencies.
//
//   npm run dev       then  node scripts/perf.mjs read  [page/fight ...]   the worker's read and the study, from memory
//   npm run preview   then  node scripts/perf.mjs pan   [page/fight ...]   a wheel step every frame: frame times, each step's cost
//                           node scripts/perf.mjs open  [page/fight ...]   opening a fight's address: the download, and the
//                                                                          timeline drawn after it
//
// The fights default to sburb's quick Nex and three-player raid; any public fight on the relay can be named instead.
// DEV and PREVIEW change where it looks (http://localhost:5173 and :4173); BROWSER names a Chromium if none is found.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [mode, ...named] = process.argv.slice(2);
if (!["read", "pan", "open"].includes(mode)) {
  console.log("node scripts/perf.mjs read|pan|open [page/fight ...]");
  process.exit(1);
}
const fights = named.length ? named : ["sburb/m1jV6hHBoE1b-RtMsZt66g", "sburb/UV0R_qgP1joM_F9P72cpAw"];
const DEV = process.env.DEV || "http://localhost:5173";
const PREVIEW = process.env.PREVIEW || "http://localhost:4173";
const RELAY = "https://relay.ghillie.workers.dev/fights/";
const browser =
  process.env.BROWSER ||
  [
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find(existsSync);
if (!browser) throw new Error("no Chrome or Edge found: set BROWSER to one");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const pct = (xs, p) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * p)];
const ms = (x) => `${x < 10 ? x.toFixed(1) : Math.round(x)} ms`;

/** A fresh headless browser with one page, and a way to talk to it. */
async function open() {
  const port = 9300 + Math.floor(Math.random() * 600);
  const proc = spawn(browser, ["--headless=new", "--hide-scrollbars", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "debrief-perf-"))}`, "--window-size=1440,1000", "about:blank"]);
  let targets = [];
  for (let i = 0; i < 100 && !targets.some((t) => t.type === "page"); i++) {
    await sleep(100);
    targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => []);
  }
  const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waiting = new Map();
  const events = [];
  const send = (method, params = {}, sessionId) =>
    new Promise((r) => {
      const i = ++id;
      waiting.set(i, r);
      ws.send(JSON.stringify(sessionId ? { id: i, method, params, sessionId } : { id: i, method, params }));
    });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) {
      waiting.get(m.id)(m);
      waiting.delete(m.id);
    } else if (m.method) {
      events.push(m);
      // the worker, where the recording is fetched: its network too, before it starts
      if (m.method === "Target.attachedToTarget") {
        const s = m.params.sessionId;
        send("Network.enable", {}, s)
          .then(() => send("Network.setCacheDisabled", { cacheDisabled: true }, s))
          .then(() => send("Runtime.runIfWaitingForDebugger", {}, s));
      }
    }
  };
  const js = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result?.result?.value;
  };
  const until = async (expr, wait = 90000) => {
    for (const t = Date.now(); Date.now() - t < wait; await sleep(50)) if (await js(expr)) return;
    throw new Error("never: " + expr);
  };
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send("Page.enable");
  return { send, js, until, events, close: () => (ws.close(), proc.kill()) };
}

const b = await open();
try {
  if (mode === "read") {
    // the dev server serves the source as modules, so the page can run the worker's read and the study on their own
    await b.send("Page.navigate", { url: DEV + "/" });
    await b.until("document.readyState === 'complete'");
    for (const f of fights) {
      const r = await b.js(`(async () => {
        const { loadFight } = await import('/src/recording/load.ts');
        const { study } = await import('/src/analysis/study.ts');
        const buf = await (await fetch(${JSON.stringify(RELAY + f + ".jsonl.gz")}, { cache: 'no-store' })).arrayBuffer();
        const url = URL.createObjectURL(new Blob([buf]));
        const reads = [], studies = [];
        let ticks = 0;
        for (let i = 0; i < 6; i++) {
          const a = performance.now();
          const { fight } = await loadFight(url);
          const b = performance.now();
          study(fight);
          const c = performance.now();
          if (i) reads.push(b - a), studies.push(c - b); // the first starts the worker
          ticks = fight.ticks;
        }
        return { bytes: buf.byteLength, ticks, reads, studies };
      })()`);
      console.log(`${f}: ${r.ticks} ticks, ${(r.bytes / 1048576).toFixed(2)} MB gzipped. Read in the worker ${ms(median(r.reads))} (median of 5), studied in ${ms(median(r.studies))}`);
    }
  } else if (mode === "pan") {
    for (const f of fights) {
      await b.send("Page.navigate", { url: `${PREVIEW}/?f=${f}` });
      await b.until("document.querySelectorAll('.tl-lane').length > 0");
      await sleep(1000);
      const r = await b.js(`(async () => {
        const el = document.querySelector('.tl-overlay');
        const box = el.getBoundingClientRect();
        // what the view is: a row of the ruler's pixels (its marks move with every zoom and pan), read outside the timing
        const ruler = document.querySelector('.tl-ruler'), rc = ruler.getContext('2d');
        const view = () => { const d = rc.getImageData(0, Math.floor(ruler.height * 0.8), ruler.width, 1).data; let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + 3 * d[i + 1] + 7 * d[i + 3]) | 0; return h; };
        const frames = [], zoom = [], pan = [];
        let last = 0, n = 0;
        await new Promise((done) => {
          const step = (now) => {
            if (last) frames.push(now - last);
            last = now;
            if (n >= 600) return done();
            // 300 frames zooming in and out about the middle; 30 more zooming in; then 270 panning that close view
            const zooming = n < 330;
            const dir = n >= 300 && n < 330 ? -1 : Math.floor(n / 30) % 2 ? 1 : -1;
            const e = new WheelEvent('wheel', { deltaY: (zooming ? 60 : 120) * dir, shiftKey: !zooming, clientX: box.left + box.width / 2, clientY: box.top + 20, bubbles: true, cancelable: true });
            const before = view();
            const a = performance.now();
            el.dispatchEvent(e); // the handler, the store, and every lane redrawn, all before it returns
            const cost = performance.now() - a;
            if (view() !== before) (zooming ? zoom : pan).push(cost);
            n++;
            requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        });
        return { lanes: document.querySelectorAll('.tl-lane').length, frames, zoom, pan };
      })()`);
      console.log(`${f}: ${r.lanes} lanes, a wheel step every frame for ${r.frames.length} frames. Frame to frame: median ${ms(median(r.frames))}, p95 ${ms(pct(r.frames, 0.95))}, ${r.frames.filter((x) => x > 1000 / 60 + 4).length} slower than 60 fps`);
      for (const [k, c] of [["zoom", r.zoom], ["pan", r.pan]]) console.log(`  a ${k} step (${c.length} moved the view): median ${ms(median(c))}, p95 ${ms(pct(c, 0.95))}, slowest ${ms(Math.max(...c))}`);
    }
  } else {
    await b.send("Network.enable");
    await b.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    await b.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `window.__drawn = 0; new MutationObserver(function (m, o) {
        if (document.querySelector('.tl-lane')) { o.disconnect(); requestAnimationFrame(function () { requestAnimationFrame(function () { window.__drawn = performance.timeOrigin + performance.now(); }); }); }
      }).observe(document, { childList: true, subtree: true });`,
    });
    for (const f of fights) {
      const runs = [];
      for (let i = 0; i < 4; i++) {
        b.events.length = 0;
        await b.send("Network.setCacheDisabled", { cacheDisabled: true });
        await b.send("Network.clearBrowserCache");
        await b.send("Page.navigate", { url: `${PREVIEW}/?f=${f}` });
        await b.until("window.__drawn > 0");
        const drawn = await b.js("window.__drawn");
        const start = await b.js("performance.timeOrigin");
        const sent = b.events.find((e) => e.method === "Network.requestWillBeSent" && e.params.request.url.includes(".jsonl.gz"));
        const done = sent && b.events.find((e) => e.method === "Network.loadingFinished" && e.params.requestId === sent.params.requestId);
        const wall = (ts) => sent.params.wallTime * 1000 + (ts - sent.params.timestamp) * 1000;
        runs.push({ total: drawn - start, download: done ? wall(done.params.timestamp) - wall(sent.params.timestamp) : NaN, after: done ? drawn - wall(done.params.timestamp) : NaN });
      }
      const range = (k) => `${Math.round(Math.min(...runs.map((r) => r[k])))}–${Math.round(Math.max(...runs.map((r) => r[k])))} ms`;
      console.log(`${f}, 4 cold opens: the address to the timeline drawn ${range("total")}; the download ${range("download")}; drawn ${range("after")} after its last byte`);
    }
  }
} finally {
  b.close();
}
process.exit(0);
