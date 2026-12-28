// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Finding something by words: as it is written, by a style of music, or nearly spelled.

/** Words that players look for, and the tags that sounds for them have. */
const STYLES: Record<string, string[]> = {
  solo: ["lead", "sustain"],
  jazz: ["clean", "natural", "smooth"],
  blues: ["crunch", "overdrive", "tube"],
  country: ["chime", "compressor", "clean"],
  funk: ["compressor", "envelope", "phaser"],
  surf: ["tremolo", "room"],
  reggae: ["dub"],
  worship: ["ambient", "swell"],
  folk: ["acoustic"],
  indie: ["chime", "chorus"],
  shoegaze: ["fuzz", "reverse", "ambient"],
  techno: ["sequence", "analogue"],
};
const LONG = 8; // letters of a word that may have two mistakes
const SHORT = 4; // fewer allow none
/** Is it at most so many letters to add, drop, change or swap from one word to the other? */
// TRLC-LINKS: REQ-SND-684
function isWithin(most: number, a: string, b: string): boolean {
  let same = 0;
  while (same < a.length && a[same] === b[same]) same++;
  const [x, y] = [a.slice(same), b.slice(same)];
  if (x === y) return true;
  if (most === 0) return false;
  const ways = [
    [x.slice(1), y],
    [x, y.slice(1)],
    [x.slice(1), y.slice(1)],
  ];
  if (x[0] === y[1] && x[1] === y[0]) ways.push([x.slice(2), y.slice(2)]);
  return ways.some(([p, q]) => isWithin(most - 1, p, q));
}
// TRLC-LINKS: REQ-SND-684
function nearly(text: string, word: string): boolean {
  if (word.length < SHORT) return false;
  const most = word.length < LONG ? 1 : 2;
  return text.split(/[^\p{L}\p{N}]+/u).some((x) => isWithin(most, x, word));
}
export interface Findable {
  /** In small letters. */
  text: string;
  tags: string[];
}
/** What has all the words. A word that nothing here has is taken for a mistake in spelling. */
// TRLC-LINKS: REQ-SND-684, REQ-SND-718
export function search<T>(l: T[], words: string, of: (x: T) => Findable): T[] {
  const all = l.map((x) => ({ x, ...of(x) }));
  let left = all;
  for (const w of words.toLowerCase().split(/\s+/).filter(Boolean)) {
    const style = STYLES[w] ?? [];
    const has = (f: Findable) => f.text.includes(w) || f.tags.some((t) => style.includes(t));
    const test = all.some(has) ? has : (f: Findable) => nearly(f.text, w);
    left = left.filter(test);
  }
  return left.map((f) => f.x);
}
