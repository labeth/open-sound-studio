// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Strokes of the hand as arrows with the counting under them: a pattern before it is played, on the tablature while it
// is, and what became of it afterwards. Down points down; a cross on the shaft is a damped stroke, a thick arrow an accent.
import { countOf, type Pattern, type Stroke } from "../../lib/practice/pattern.ts";
import { habitsOf, type Rounds, type StepMark } from "../../lib/practice/rounds.ts";
import { doubts, rounds as heardRounds, pattern } from "../../state/practice.ts";

const SAID: Record<StepMark, string> = {
  right: "right",
  "other way": "the other way",
  "not damped": "not damped",
  damped: "damped",
  missing: "missing",
  unsure: "not sure",
};
// TRLC-LINKS: REQ-SND-915
export function wordsOf({ way, muted, accent }: Stroke): string {
  return `${way}${muted ? ", damped" : ""}${accent ? ", with weight" : ""}`;
}
// TRLC-LINKS: REQ-SND-915
export function Arrow({ stroke, mark }: { stroke: Stroke; mark?: StepMark }) {
  const name = `${wordsOf(stroke)}${mark ? `: ${SAID[mark]}` : ""}`;
  return (
    <svg
      class={`stroke ${stroke.accent ? "accent" : ""}`}
      data-way={stroke.way}
      data-mark={mark}
      viewBox="0 0 24 36"
      role="img"
      aria-label={name}
    >
      <g transform={stroke.way === "up" ? "rotate(180 12 18)" : undefined}>
        <path d="M12 3v28M4 22.5l8 9 8-9" />
        {stroke.muted && <path class="cross" d="M6 7l12 9M18 7 6 16" />}
      </g>
    </svg>
  );
}
/** What one stroke shows while it is played: that it came, and whether it was damped. Its way is only told over several
 *  rounds, so nothing is said of it here. */
// TRLC-LINKS: REQ-SND-917
export function plainOf(mark: StepMark | undefined): StepMark | undefined {
  return mark === "missing" || mark === "damped" || mark === "not damped" ? mark : undefined;
}
/** One bar of a pattern; of four steps in a beat only the first is named, there is no room for more. */
// TRLC-LINKS: REQ-SND-915
export function PatternRow({ p }: { p: Pattern }) {
  return (
    <span class="patternrow">
      {p.strokes.map((s, i) => (
        <span key={i} class="beatstep">
          {s ? <Arrow stroke={s} /> : <i class="rest" />}
          <small aria-hidden="true">{p.steps < 4 || i % p.steps === 0 ? countOf(p, i) : ""}</small>
        </span>
      ))}
    </span>
  );
}
const Outcome = ({ bad, words }: { bad: boolean; words: string }) => (
  <span class={`outcome ${bad ? "bad" : "good"}`}>{words}</span>
);
interface StepProps {
  p: Pattern;
  r: Rounds;
  step: number;
}
/** What became of a step: only a habit is told here, and that every round was there; a doubt is left to `Doubts`. */
// TRLC-LINKS: REQ-SND-917
function StepResult({ p, r, step }: StepProps) {
  const n = r.marks.length;
  const found = habitsOf(p, r).find((f) => f.step === step);
  if (found?.cause === "extra") return <Outcome bad words={`${found.rounds.length} too many`} />;
  if (found) return <Outcome bad words={`${n - found.rounds.length} of ${n}`} />;
  const sure = p.strokes[step] && r.taken.every((row) => row[step]);
  return <Outcome bad={false} words={sure ? `${n} of ${n}` : ""} />;
}
/** What came once or twice, and down or up: closed until the player asks for it, since it is wrong too often. */
// TRLC-LINKS: REQ-SND-917
export function Doubts() {
  if (!doubts.value.length) return null;
  return (
    <details class="doubts">
      <summary>What I am not sure about</summary>
      <p class="hint">
        What came once or twice, the weight, and down or up. This is often wrong, and it changes nothing in the points.
      </p>
      <ul>
        {doubts.value.map((words) => (
          <li key={words}>{words}</li>
        ))}
      </ul>
    </details>
  );
}
/** Each step of the pattern over all rounds. */
// TRLC-LINKS: REQ-SND-917
export function PatternSheet() {
  const [p, r] = [pattern.value, heardRounds.value];
  if (!p || !r) return null;
  return (
    <>
      <h3 class="legend">
        {p.name}, {r.marks.length} rounds
      </h3>
      <div class="patternsheet">
        {p.strokes.map((s, i) => (
          <span key={i} class="beatstep">
            {s ? <Arrow stroke={s} /> : <i class="rest" />}
            <small aria-hidden="true">{countOf(p, i)}</small>
            <StepResult p={p} r={r} step={i} />
          </span>
        ))}
      </div>
    </>
  );
}
