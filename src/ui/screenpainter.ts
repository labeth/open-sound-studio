// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The unit's renderer in WebAssembly (screen/, from the firmware's ohfw-screen crate): the same
// picture as on the unit, to the pixel.
import type { ModuleInfo } from "../lib/faustui.ts";
import { writeParams } from "../lib/ohx.ts";
import { live } from "../state/listen.ts";

export const WIDTH = 800;
export const HEIGHT = 480;
const METERS = 4;
/** Numbers in front of the data: sizes of its parts, page, touched control, mark. */
const HEAD = 7;

interface Renderer {
  memory: WebAssembly.Memory;
  alloc(n: number): number;
  /** Address of the pixels, or 0 when the description is refused. */
  draw(input: number): number;
}
export interface View {
  values: number[];
  page: number;
  /** The control that was turned last, 0..5; -1 for none. */
  touched: number;
}
let made: Promise<Renderer | null> | null = null;
// TRLC-LINKS: REQ-SND-707
async function load(): Promise<Renderer | null> {
  const r = await fetch("screen/screen.wasm");
  if (!r.ok) return null;
  return (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports as unknown as Renderer;
}
// TRLC-LINKS: REQ-SND-707
export function renderer(): Promise<Renderer | null> {
  return (made ??= load().catch(() => null));
}

/** Draws one sound; keeps its input buffer, and draws only when something changed. */
export class Painter {
  private readonly r: Renderer;
  private readonly head: number;
  private readonly numbers: number;
  private readonly sizes: number[];
  private readonly mark: number;
  private last = "";
  // TRLC-LINKS: REQ-SND-707
  constructor(r: Renderer, info: ModuleInfo) {
    const ui = new TextEncoder().encode(JSON.stringify(info.ui));
    const params = writeParams(info.params);
    const at = 4 * HEAD + ((ui.length + 3) & ~3);
    this.r = r;
    this.mark = Number(info.unfinished);
    this.sizes = [ui.length, params.length, info.params.length, METERS];
    this.head = r.alloc(at + params.length + 4 * (info.params.length + METERS));
    this.numbers = this.head + at + params.length;
    const mem = new Uint8Array(r.memory.buffer);
    mem.set(ui, this.head + 4 * HEAD);
    mem.set(params, this.head + at);
  }
  // TRLC-LINKS: REQ-SND-707
  paint(g: CanvasRenderingContext2D, v: View): void {
    const heard = live.levels.meters[0] ?? [];
    const meters = Array.from({ length: METERS }, (_, i) => Math.round((heard[i] ?? 0) * 100) / 100);
    const now = JSON.stringify([v, meters]);
    if (now === this.last) return;
    this.last = now;
    new Int32Array(this.r.memory.buffer, this.head, HEAD).set([...this.sizes, v.page, v.touched, this.mark]);
    new Float32Array(this.r.memory.buffer, this.numbers, v.values.length + METERS).set([...v.values, ...meters]);
    const p = this.r.draw(this.head);
    // Drawing may have moved the memory: the buffer has to be asked for again.
    if (p)
      g.putImageData(
        new ImageData(new Uint8ClampedArray(this.r.memory.buffer.slice(p, p + 4 * WIDTH * HEIGHT)), WIDTH, HEIGHT),
        0,
        0,
      );
  }
}
