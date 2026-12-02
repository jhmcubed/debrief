import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { study } from "../src/analysis/study";
import { parseBytes } from "../src/recording/parse";
import { FIXTURES } from "./fixtures";

// How long a recording takes to read and study from its gzipped bytes, as the median of five (`npm run bench` lists
// them). The budget is loose on purpose: it's here to catch a parse that goes quadratic, not to race.
describe("speed", () => {
  for (const [name, file] of Object.entries(FIXTURES)) {
    it(`reads and studies ${name} well inside a second`, async ({ annotate }) => {
      const bytes = new Uint8Array(readFileSync(resolve("tests/fixtures", file)));
      const ms: number[] = [];
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        study(await parseBytes(bytes));
        ms.push(performance.now() - t0);
      }
      const median = ms.sort((a, b) => a - b)[2];
      await annotate(`${Math.round(bytes.length / 1024)} KB gzipped: ${median.toFixed(1)} ms`);
      expect(median).toBeLessThan(1000);
    });
  }
});
