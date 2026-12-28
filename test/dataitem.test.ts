// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { expect, test } from "vitest";
import { writeContainer } from "../src/lib/container.ts";
import { lengthOf, samplesIn } from "../src/lib/dataitem.ts";

// TRLC-LINKS: REQ-SND-770
function aLengthReadsAsOnTheUnit(samples: number, most: number, text: string): void {
  expect(lengthOf(samples, most)).toBe(text);
}
test.each([
  [9600, 0, "200 ms"],
  [9600, 1920, "40 of 200 ms used"],
  [1920, 1920, "40 ms"],
  [1000, 1920, "21 ms"],
  [24, 0, "1 ms"],
])("%i samples in a sound that plays %i read as %s", aLengthReadsAsOnTheUnit);

interface Head {
  rate: number;
  samples: number;
  channels: number;
  /** 0 for 32-bit floats, 1 for 16-bit whole numbers with a scale for each channel. */
  type: number;
}
/** A response in the unit's form, whose header can say something else than its samples. */
// TRLC-LINKS: REQ-SND-783
function response(data: Uint8Array, head: Partial<Head>): Parameters<typeof samplesIn>[0] {
  const { rate, samples, channels, type } = { rate: 48000, samples: 3, channels: 1, type: 0, ...head };
  const irhd = new Uint8Array(new Uint32Array([rate, samples, channels, type, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).buffer);
  const chunks = [
    { tag: "IRHD", data: irhd },
    { tag: "SAMP", data },
  ];
  return { name: "Room", bytes: writeContainer("OHSI", chunks, true) };
}
// TRLC-LINKS: REQ-SND-783
function floats(...x: number[]): Uint8Array {
  return new Uint8Array(new Float32Array(x).buffer);
}
// TRLC-LINKS: REQ-SND-783
function theFirstChannelIsRead(): void {
  expect([...samplesIn(response(floats(1, 0.5, -1), {}))]).toEqual([1, 0.5, -1]);
  const two = response(floats(1, 0.5, -1, 9, 9, 9), { channels: 2 });
  expect([...samplesIn(two)]).toEqual([1, 0.5, -1]);
  const whole = new Uint8Array(new Int16Array([32767, 0, -32767, 9, 9, 9]).buffer);
  const packed = response(new Uint8Array([...floats(0.5, 2), ...whole]), { channels: 2, type: 1 });
  samplesIn(packed).forEach((x, i) => expect(x).toBeCloseTo([0.5, 0, -0.5][i], 6));
}
test("of an impulse response the first channel is played, in both forms", theFirstChannelIsRead);
// TRLC-LINKS: REQ-SND-783
function aFalseHeaderIsRefused(file: Parameters<typeof samplesIn>[0], message: string): void {
  expect(() => samplesIn(file)).toThrow(message);
}
test.each([
  [response(floats(1, 2, 3), { rate: 44100 }), "Room is not at 48 kHz"],
  [response(floats(1, 2, 3), { samples: 4 }), "Room is shorter than it says"],
  [response(floats(1, 2, 3), { samples: 0xffffffff }), "Room is shorter than it says"],
  [response(floats(1, 2, 3), { samples: 0 }), "Room is shorter than it says"],
  [response(floats(1, 2), { samples: 2, channels: 0xffffffff, type: 1 }), "Room is shorter than it says"],
  [response(floats(1, Number.NaN, 3), {}), "Room holds values that are not numbers"],
  [response(floats(1, Number.POSITIVE_INFINITY, 3), {}), "Room holds values that are not numbers"],
])("a response that is not what it says is refused (%#)", aFalseHeaderIsRefused);
