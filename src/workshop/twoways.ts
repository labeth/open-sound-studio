// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Two shapes that a row of parts cannot have: side by side, where the sound goes two ways at once and is mixed again,
// and around again, where what comes out of a part goes in once more, a little later.
import { titleOf } from "./comment.ts";
import { above, type Change, freeName } from "./edit.ts";
import { takesOfKey } from "./keys.ts";
import { bare, type Definition, definitionsOf, everyPart, type Place, type Program, type Tree } from "./tree.ts";
import type { Way } from "./ways.ts";

export type Shape = "beside" | "around";
export const SHAPES: Record<Shape, { name: string; says: string }> = {
  beside: {
    name: "Side by side",
    says: "Splits the sound before this part. One half goes through it, the other goes a second way, where you can put other parts. Then both are mixed.",
  },
  around: {
    name: "Around again",
    says: "What comes out of this part goes in again a little later, and quieter each time. Parts that you put on the way back change it with every round.",
  },
};
/** Its slider for how much goes in again. */
export const HOW_MUCH = "How much";
interface New {
  wish: string;
  text: (name: string) => string;
}
const PLAIN: New = {
  wish: "second_way",
  text: (n) =>
    `// "Second way": the sound as it was before the two ways part. Put other parts behind it.\n${n} = *(1);`,
};
const MIX: New = {
  wish: "mix_both",
  text: (n) => `// "Mix both": how much you hear of each way.
${n}(first, second) = first * (1 - mix) + second * mix
with {
    // "Mix", 0 to 1: 0 is only the first way, 1 is only the second.
    mix = 0.5;
};`,
};
/** What comes back passes here, whatever stands on its way: `tanh` never gives more than 1, and that is multiplied by a
 * number below 1. So no part in the loop, and nothing that moves one, can make it grow without end. */
const JOIN: New = {
  wish: "comes_back",
  text: (n) => `// "What comes back": adds it to the sound, never as strong as full level, so that it cannot run away.
${n}(back, sound) = sound + ma.tanh(back) * again * even
with {
    // (evens out how much louder the part makes a quiet sound, so that each round is quieter than the one before)
    even = 1;
    // "${HOW_MUCH}", 0 to 0.95: how much of it goes in again.
    again = 0.5;
};`,
};
const LATER: New = {
  wish: "way_back",
  text: (n) => `// "Way back": holds the sound for a moment before it goes in again.
${n} = de.fdelay(65536, time * ma.SR / 1000)
with {
    // "How long", 2 to 1000 ms: the time for one round.
    time = 280;
};`,
};
/** How much the part multiplies a quiet sound by: a distortion makes much of little, and every round would be as loud as
 * the one before. The limit stays, as nothing is made larger here. */
// TRLC-LINKS: REQ-SND-986
export function evenedOut(w: Way, gain: number): Way {
  const even = Number(Math.min(1, 1 / gain).toPrecision(2));
  const put = (t: string) => t.replace("    even = 1;", `    even = ${even};`);
  return { ...w, shows: put(w.shows), changes: w.changes.map((c) => ({ ...c, insert: put(c.insert) })) };
}
const QUIET = 0.003;
/** Two programs: a very quiet sound alone, and the same through the part. */
// TRLC-LINKS: REQ-SND-986
export function throughQuietly({ program, at }: Pick<Around, "program" | "at">): [Change[], Change[]] {
  const own = definitionsOf(program.body);
  const process = own.find((d) => d.name === "process")!;
  const { from, to } = process.body;
  const part = program.text.slice(at.from, at.to);
  const put = (insert: string): Change[] => [{ from, to, insert }];
  return [put(`*(${QUIET})`), put(`*(${QUIET}) : (${part})`)];
}
const PARTS: Record<Shape, New[]> = { beside: [PLAIN, MIX], around: [JOIN, LATER] };

export interface Around {
  program: Program;
  all: Definition[];
  /** The definition in the text that the new ones stand above. */
  outer: Definition;
  /** The part that is chosen. */
  at: Place;
}
/** Whether a part stands in the text so that brackets can go around it. */
// TRLC-LINKS: REQ-SND-985
function treeAt(d: Definition, at: Place): Tree | undefined {
  return everyPart(d.body).find((x) => x.from === at.from && x.to === at.to);
}
/** The text of a part, in brackets where it is a row. */
// TRLC-LINKS: REQ-SND-985
function inBrackets(x: Tree, text: string): string {
  const written = text.slice(x.from, x.to);
  return ["name", "call", "member", "brackets"].includes(x.t) || bare(x) !== x ? written : `(${written})`;
}
interface Laid {
  row: string;
  /** The new part that is marked. */
  mark: string;
  /** What is said before and after the name of the part. */
  done: [string, string];
}
/** How the part and the new ones are joined. */
const LAID: Record<Shape, (part: string, names: string[]) => Laid> = {
  beside: (part, [way, mix]) => ({
    ...{ row: `(_ <: ${part}, ${way} : ${mix})`, mark: way },
    done: ["the sound goes two ways at", ""],
  }),
  around: (part, [sum, back]) => ({
    ...{ row: `((${sum} : ${part}) ~ ${back})`, mark: back },
    done: ["what comes out of", " goes in again"],
  }),
};
// TRLC-LINKS: REQ-SND-985
export function shaped(k: Shape, { program, all, outer, at }: Around): Way | null {
  const x = treeAt(outer, at);
  // (a second way past the part that the key closes would never end)
  if (!x || (k === "beside" && takesOfKey(x, all).includes("gate"))) return null;
  const { text } = program;
  const part = inBrackets(x, text);
  const names = PARTS[k].map((n) => freeName(n.wish, all));
  const lines = PARTS[k].map((n, i) => n.text(names[i])).join("\n\n");
  const { row, mark, done } = LAID[k](part, names);
  const start = above(text, outer);
  const changes: Change[] = [
    { from: start, to: start, insert: `${lines}\n\n` },
    { from: at.from, to: at.to, insert: row },
  ];
  const title = x.t === "name" ? titleOf(x.text, { text, definitions: all }) : "this part";
  const { name, says } = SHAPES[k];
  return { id: k, name, says, changes, shows: lines, mark, done: `${done[0]} “${title}”${done[1]}` };
}
