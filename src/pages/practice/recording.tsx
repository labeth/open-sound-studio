// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// A recording by choice: what it is and what its file holds, said before it begins, and the drawing of it afterwards.
import { LONGEST, outline, type Recording, TAPE_RATE } from "../../lib/practice/tape.ts";
import { beginRecorded, canRecord } from "../../state/practice.ts";
import { recorded, saveTape, throwAway } from "../../state/recording.ts";
import { Icon } from "../../ui/icons.tsx";

/** Stands above the button, so it is read before anything is recorded. */
// TRLC-LINKS: REQ-SND-909, REQ-SND-974
export function RecordOffer() {
  if (!canRecord.value) return null;
  return (
    <section>
      <h2 class="name">Recording</h2>
      <p>
        If you like, one run is recorded: all the sound of this input, from the count-in to the end or your first pause,
        at most {LONGEST / 60} minutes. With a microphone that is also what is said in the room.
      </p>
      <p>
        Afterwards you see it drawn, and save it as a file on this computer or throw it away. The file holds the sound,
        the strokes and chords that were asked for, the pattern, the tempo, and what the eight clicks and the warm-up
        found. It holds no name, date or song title. Nothing is sent.
      </p>
      <button class="btn" onClick={beginRecorded}>
        Start and record
      </button>
    </section>
  );
}
const ROW = 8; // seconds
const WIDE = 400;
const HALF = 20;
/** The sound as a shape around the middle, and a line for each stroke that was asked for. */
// TRLC-LINKS: REQ-SND-975
function Row({ r, from, loudest }: { r: Recording; from: number; loudest: number }) {
  const x = (time: number) => ((time - from) / ROW) * WIDE;
  const sizes = outline(r, { from, to: from + ROW }, WIDE).map((v) => (HALF * v) / loudest);
  const above = sizes.map((v, i) => `${i} ${HALF - v}`);
  const below = sizes.map((v, i) => `${i} ${HALF + v}`).toReversed();
  const asked = r.asked.filter(({ time }) => time >= from && time < from + ROW);
  const name = `From ${from} to ${from + ROW} seconds: ${asked.length} strokes were asked for`;
  return (
    <svg viewBox={`0 0 ${WIDE} ${2 * HALF}`} preserveAspectRatio="none" role="img" aria-label={name}>
      <path class="sound" d={`M${[...above, ...below].join("L")}Z`} />
      {asked.map(({ time, due }) => (
        <path key={time} class="beat" d={`M${x(time)} ${HALF}V${due.stroke?.way === "up" ? 0 : 2 * HALF}`} />
      ))}
    </svg>
  );
}
// TRLC-LINKS: REQ-SND-975
export function Recorded() {
  if (!recorded.value) return null;
  const { recording: r } = recorded.value;
  const seconds = r.samples.length / TAPE_RATE;
  const loudest = Math.max(0.001, ...outline(r, { from: 0, to: seconds }, WIDE));
  return (
    <section class="recorded" aria-label="Your recording">
      <h3 class="legend">Your recording, {Math.round(seconds)} seconds</h3>
      {Array.from({ length: Math.ceil(seconds / ROW) }, (_, i) => (
        <Row key={i} r={r} from={i * ROW} loudest={loudest} />
      ))}
      <p class="hint">
        The yellow lines are the strokes that were asked for: below the middle down, above it up.
        {r.missing.length > 0 && " Some of the sound did not arrive; it is silent there."}
      </p>
      <p>It is only in this page and is gone when you play again or leave, unless you save it.</p>
      <div class="row">
        <button class="btn" onClick={() => void saveTape()}>
          <Icon name="export" />
          Save as a file
        </button>
        <button class="btn" onClick={throwAway}>
          Throw away
        </button>
      </div>
    </section>
  );
}
