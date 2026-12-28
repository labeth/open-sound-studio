// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A neural amplifier model of the unit (docs/formats.md section 4) as the numbers that the preview's player of it
// takes (library/host/wavenet.h).
import { DecodeError, Reader } from "./bytes.ts";
import { need, readContainer } from "./container.ts";

/** What the player has room for. */
const MOST = { arrays: 4, layers: 64, channels: 16, dilation: 4096 } as const;
/** Codes of the file: the architecture WaveNet, the activation tanh, weights that are not packed. */
const [WAVENET, TANH, FLOATS] = [1, 1, 0];
const KERNEL = 3;

interface LayerArray {
  inputs: number;
  heads: number;
  channels: number;
  bias: number;
  dilations: number[];
}
// TRLC-LINKS: REQ-SND-787
function words(r: Reader, n: number): number[] {
  return Array.from({ length: n }, () => r.u32());
}
// TRLC-LINKS: REQ-SND-787
function readArray(r: Reader): LayerArray | null {
  const [inputs, condition, heads, channels, kernel, activation, gated, bias, layers] = words(r, 9);
  const known = [condition, kernel, activation, gated].join() === [1, KERNEL, TANH, 0].join();
  if (!known || layers > MOST.layers) return null;
  return { inputs, heads, channels, bias, dilations: words(r, layers) };
}
/** Whether an array fits behind the one before it and into the player. */
// TRLC-LINKS: REQ-SND-787
function fits(a: LayerArray, before: LayerArray | undefined): boolean {
  const joins = a.inputs === (before?.channels ?? 1) && a.channels === (before?.heads ?? a.channels);
  const wide = Math.max(a.channels, a.heads) > MOST.channels;
  return joins && !wide && a.dilations.every((d) => d >= 1 && d <= MOST.dilation);
}
// TRLC-LINKS: REQ-SND-787
function readShape(arch: Uint8Array): { scale: number; arrays: LayerArray[] } | null {
  const r = new Reader(arch);
  const count = r.u32();
  const scale = r.f32();
  if (count > MOST.arrays) return null;
  const arrays = Array.from({ length: count }, () => readArray(r)).filter((a) => a !== null);
  const layers = arrays.reduce((n, a) => n + a.dilations.length, 0);
  const good = arrays.length === count && layers <= MOST.layers && arrays.every((a, i) => fits(a, arrays[i - 1]));
  return good && arrays.at(-1)?.heads === 1 ? { scale, arrays } : null;
}
/** The number of weights: into an array, of its layers, and of its head. */
// TRLC-LINKS: REQ-SND-787
function weightsOf({ inputs, heads, channels: c, bias, dilations }: LayerArray): number {
  const layer = c * c * KERNEL + c + c + c * c + c;
  return c * inputs + dilations.length * layer + heads * (c + bias);
}
/** The tensors one behind the other, as the table has them. */
// TRLC-LINKS: REQ-SND-787
function readWeights(table: Uint8Array, data: Uint8Array): number[] {
  const r = new Reader(table);
  return words(r, 1).flatMap((count) =>
    Array.from({ length: count }, () => {
      const [, , , type, , , , at, size] = words(r, 10);
      const values = new Reader(data.subarray(at, at + size));
      return type === FLOATS ? Array.from({ length: size / 4 }, () => values.f32()) : [];
    }).flat(),
  );
}
/** The factor of a gain, within the range of the unit. */
// TRLC-LINKS: REQ-SND-787
function factor(db: number): number {
  return 10 ** (Math.max(-40, Math.min(40, db)) / 20);
}
/** The gains before and behind a model. */
// TRLC-LINKS: REQ-SND-787
function readGains(head: Uint8Array): number[] {
  const r = new Reader(head);
  const [architecture] = words(r, 8);
  return architecture === WAVENET ? [factor(r.f32()), factor(r.f32())] : [];
}
/** A model that is not what its file says, or none that the unit plays, is refused before a program gets it. */
// TRLC-LINKS: REQ-SND-787
export function modelIn({ name, bytes }: { name: string; bytes: Uint8Array }): Float32Array<ArrayBuffer> {
  const chunks = readContainer(bytes, "OHSM");
  const gains = readGains(need(chunks, "MDHD"));
  const shape = gains.length ? readShape(need(chunks, "ARCH")) : null;
  if (!shape) throw new DecodeError(`${name} is a model of a kind that the unit cannot play.`);
  const weights = readWeights(need(chunks, "TENS"), need(chunks, "DATA"));
  if (weights.length !== shape.arrays.reduce((n, a) => n + weightsOf(a), 0))
    throw new DecodeError(`${name} has fewer or more weights than its shape needs. Import the original file again.`);
  const arrays = shape.arrays.flatMap((a) => [
    a.inputs,
    a.heads,
    a.channels,
    a.bias,
    a.dilations.length,
    ...a.dilations,
  ]);
  const all = Float32Array.from([...gains, shape.arrays.length, ...arrays, ...weights, shape.scale]);
  if (!all.every(Number.isFinite)) throw new DecodeError(`${name} holds values that are not numbers.`);
  return all;
}
