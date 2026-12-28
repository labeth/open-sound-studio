// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// WAV files for the unit's builder: 32-bit float, 48 kHz.
import type { Stereo } from "../src/audio/voices.ts";

const RATE = 48000;
const HEAD = 44;
// TRLC-LINKS: REQ-SND-701
export function writeWav(samples: Float32Array): Uint8Array {
  const b = Buffer.alloc(HEAD + 4 * samples.length);
  b.write("RIFF", 0);
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  [16, 0x10003, RATE, 4 * RATE, 0x200004].forEach((v, i) => b.writeUInt32LE(v, 16 + 4 * i));
  b.write("data", 36);
  b.writeUInt32LE(4 * samples.length, 40);
  samples.forEach((x, i) => b.writeFloatLE(x, HEAD + 4 * i));
  return b;
}
/** The channels of a file with 16-, 24- or 32-bit samples (3: float). */
// TRLC-LINKS: REQ-SND-701
export function readWav(b: Buffer): Stereo {
  const fmt = b.indexOf("fmt ") + 8;
  const data = b.indexOf("data") + 8;
  const channels = b.readUInt16LE(fmt + 2);
  const width = b.readUInt16LE(fmt + 14) / 8;
  const at = (i: number) =>
    b.readUInt16LE(fmt) === 3
      ? b.readFloatLE(data + i * width)
      : b.readIntLE(data + i * width, width) / 2 ** (8 * width - 1);
  const side = (c: number) =>
    Float32Array.from({ length: b.readUInt32LE(data - 4) / width / channels }, (_, i) => at(i * channels + c));
  return { l: side(0), r: side(channels - 1) };
}
