// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Every place of the practice page that says that something was wrong: while playing and afterwards. Whoever played as
// written must find none.
import { h } from "preact";
import { Play } from "../src/pages/practice/play.tsx";
import { Result } from "../src/pages/practice/result.tsx";
import { advice, marks, played, result, strokes } from "../src/state/practice.ts";
import { type Drawn, drawn } from "./drawn.ts";

const EDGE = 0.1; // beats before a stroke at which it may be heard already
const WRONG = ["wrong", "missed", "early", "late"];
// TRLC-LINKS: REQ-SND-904, REQ-SND-917
function signsIn(all: Drawn[]): string[] {
  return all.flatMap(({ props, inside }) => {
    const looks = `${props.class ?? ""}`.split(" ");
    // A count of none, among the others.
    if (looks.includes("zero")) return [];
    return [
      ...(WRONG.includes(`${props["data-sign"]}`) ? [`a sign: ${props["data-sign"]}`] : []),
      ...(props["data-mark"] ? [`an arrow: ${props["data-mark"]}`] : []),
      ...(looks.includes("bad") ? ["a step of the pattern"] : []),
      ...signsIn(inside),
    ];
  });
}
// TRLC-LINKS: REQ-SND-904, REQ-SND-917
export function wrongSaid(): string[] {
  const [all, heard] = [marks.value, strokes.value];
  const { dues } = played.value!;
  const found = signsIn(drawn(h(Result, {})));
  if ((result.value.points ?? 100) < 100) found.push("the points");
  if (advice.value!.cause !== "clean") found.push(`the advice: ${advice.value!.cause}`);
  // The same marks as they come in, one after the other.
  for (let n = 1; n <= all.length; n++) {
    marks.value = all.slice(0, n);
    strokes.value = heard.filter((s) => s.at < (dues[n]?.at ?? Number.POSITIVE_INFINITY) - dues[0].at - EDGE);
    found.push(...signsIn(drawn(h(Play, {}))).map((s) => `while playing, ${s}`));
  }
  marks.value = all;
  strokes.value = heard;
  return [...new Set(found)];
}
