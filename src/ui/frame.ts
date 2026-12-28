// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// One animation frame loop for everything that moves with the sound.
const jobs = new Set<(t: number) => void>();
let running = false;
// TRLC-LINKS: REQ-SND-714
function tick(t: number): void {
  for (const j of jobs) j(t);
  if (jobs.size) requestAnimationFrame(tick);
  else running = false;
}
// TRLC-LINKS: REQ-SND-714
export function onFrame(f: (t: number) => void): () => void {
  jobs.add(f);
  if (!running) {
    running = true;
    requestAnimationFrame(tick);
  }
  return () => void jobs.delete(f);
}
/** Fit a canvas to its box and the screen's pixels; returns the CSS size. */
// TRLC-LINKS: REQ-SND-714
export function fit(c: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number } {
  const r = Math.min(2, devicePixelRatio || 1);
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) {
    c.width = Math.round(w * r);
    c.height = Math.round(h * r);
  }
  const g = c.getContext("2d")!;
  g.setTransform(r, 0, 0, r, 0, 0);
  return { g, w, h };
}
