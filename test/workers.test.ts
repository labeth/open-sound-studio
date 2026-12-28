// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Whoever adds a worker starts it in the one way that keeps it from the network (e2e/network.spec.ts tries them).
import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

// TRLC-LINKS: REQ-SND-694
function eachWorkerIsStartedClosed(): void {
  const all = globSync("src/**/*.{ts,tsx}").map((file) => ({ file, text: readFileSync(file, "utf8") }));
  const starts = all.filter((f) => /new (Shared)?Worker\(|serviceWorker/.test(f.text)).map((f) => f.file);
  expect(starts).toEqual(["src/lib/startworker.ts"]);
  const workers = all.filter((f) => f.file.endsWith(".worker.ts"));
  expect(workers.length).toBeGreaterThanOrEqual(4);
  for (const { file, text } of workers) expect(text, file).toMatch(/^closeNetwork\(\);$/m);
}
test("each worker is started by startWorker and closes the network first", eachWorkerIsStartedClosed);
