import "@testing-library/jest-dom/vitest";

// jsdom draws nothing. Each canvas gets a 2D context that takes every call, so the lanes run as they would in a page;
// a test can count what was drawn through `drawCalls`.
export const drawCalls = { n: 0 };
const contexts = new WeakMap<HTMLCanvasElement, unknown>();
function context(canvas: HTMLCanvasElement) {
  const props: Record<PropertyKey, unknown> = { canvas };
  return new Proxy(props, {
    get: (o, k) => {
      if (k in o) return o[k];
      if (k === "measureText") return (s: string) => ({ width: s.length * 7 });
      return () => {
        if (k === "clearRect") drawCalls.n++;
      };
    },
    set: (o, k, v) => ((o[k] = v), true),
  });
}
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
  if (!contexts.has(this)) contexts.set(this, context(this));
  return contexts.get(this);
} as never;

// (and no layout: a ResizeObserver that never fires)
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;
