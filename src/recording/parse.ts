import { FightBuilder, type Fight } from "./fight";

export interface Progress {
  /** bytes read from the network or the file (compressed) */
  read: number;
  /** the whole, when known */
  total: number | null;
  lines: number;
}

/**
 * A recording's bytes (gzipped or plain) into a Fight, as they stream in: unzipped with DecompressionStream, decoded,
 * split into lines and fed to the builder a line at a time, so a long raid is never held as one string.
 */
export async function parseStream(
  bytes: ReadableStream<Uint8Array>,
  opts: { total?: number | null; onProgress?: (p: Progress) => void } = {},
): Promise<Fight> {
  const builder = new FightBuilder();
  let read = 0;
  let gz: boolean | null = null;
  const counted = bytes.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctl) {
        read += chunk.byteLength;
        ctl.enqueue(chunk);
      },
    }),
  );
  // (gzip or not is decided by the first two bytes, 1f 8b)
  const [peek, body] = counted.tee();
  const r0 = peek.getReader();
  const first = await r0.read();
  r0.cancel().catch(() => {});
  gz = !!first.value && first.value[0] === 0x1f && first.value[1] === 0x8b;
  const unzipped = gz ? body.pipeThrough(new DecompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>) : body;
  const reader = unzipped.pipeThrough(new TextDecoderStream() as unknown as TransformStream<Uint8Array, string>).getReader();
  let rest = "";
  let lastReport = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const text = rest + value;
    let a = 0;
    let b: number;
    while ((b = text.indexOf("\n", a)) >= 0) {
      builder.feedText(text.slice(a, b));
      a = b + 1;
    }
    rest = text.slice(a);
    if (opts.onProgress && builder.lines - lastReport > 2000) {
      lastReport = builder.lines;
      opts.onProgress({ read, total: opts.total ?? null, lines: builder.lines });
    }
  }
  if (rest) builder.feedText(rest);
  opts.onProgress?.({ read, total: opts.total ?? null, lines: builder.lines });
  return builder.finish();
}

/** A whole recording already in memory (a test's fixture, a dropped file). */
export function parseBytes(bytes: Uint8Array): Promise<Fight> {
  // (in slices, as a download arrives; jsdom's Blob has no stream(), so the stream is made here)
  const SLICE = 64 * 1024;
  let at = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(ctl) {
      if (at >= bytes.length) return ctl.close();
      ctl.enqueue(bytes.subarray(at, Math.min(bytes.length, at + SLICE)));
      at += SLICE;
    },
  });
  return parseStream(stream);
}
