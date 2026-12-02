import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseBytes } from "../src/recording/parse";
import type { Fight } from "../src/recording/fight";

/** sburb's own recorded fights (outside.wiki/sburb), kept as test data with their say-so. */
export const FIXTURES = {
  nexFast: "sburb-nex-fast.jsonl.gz",
  nexSlow: "sburb-nex-slow.jsonl.gz",
  madAngel: "sburb-mad-angel.jsonl.gz",
  duke: "sburb-duke.jsonl.gz",
} as const;

const cache = new Map<string, Promise<Fight>>();

export function fixture(name: keyof typeof FIXTURES): Promise<Fight> {
  const file = FIXTURES[name];
  if (!cache.has(file)) {
    const bytes = readFileSync(fileURLToPath(new URL("./fixtures/" + file, import.meta.url)));
    cache.set(file, parseBytes(new Uint8Array(bytes)));
  }
  return cache.get(file)!;
}
