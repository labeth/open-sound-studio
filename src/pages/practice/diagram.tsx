// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The shape of a chord on the neck: where each finger goes, which strings ring, and which one did not.
import { type Due, fretsOf, TUNING } from "../../lib/practice/song.ts";
import { leftHanded } from "../../state/practice.ts";

const FRETS = 4;
const GAP = 20; // from string to string
const FRET = 24;
const TOP = 22;
const LEFT = 16;
const LAST = LEFT + 5 * GAP;
const LINES = Array.from({ length: FRETS + 1 }, (_, i) => TOP + i * FRET);

/** Left to right as the player sees it; mirrored for a left-handed one. */
// TRLC-LINKS: REQ-SND-902
function xOf(string: number): number {
  return leftHanded.value ? LAST - string * GAP : LEFT + string * GAP;
}
/** The frets of a chord as the song file writes them. */
// TRLC-LINKS: REQ-SND-902
export function shapeOf(d: Due): string {
  const frets = TUNING.map((_, s) => d.notes.find((n) => n.string === s)?.fret);
  const wide = frets.some((f) => f !== undefined && f > 9);
  return frets.map((f) => f ?? "x").join(wide ? "-" : "");
}
interface Place {
  string: number;
  fret: number | null;
  finger: string;
  silent: boolean;
}
// TRLC-LINKS: REQ-SND-902
function Above({ string, fret, silent }: Place) {
  const x = xOf(string);
  if (fret !== null && fret > 0 && !silent) return null;
  if (silent) return <path class="gone" d={`M${x - 5} 5l10 10M${x + 5} 5l-10 10`} />;
  return fret === 0 ? (
    <circle class="open" cx={x} cy={11} r={4.5} />
  ) : (
    <path class="mute" d={`M${x - 3.5} 7.5l7 7M${x + 3.5} 7.5l-7 7`} />
  );
}
// TRLC-LINKS: REQ-SND-902
function Finger({ string, fret, finger, first, silent }: Place & { first: number }) {
  if (!fret) return null;
  const y = TOP + (fret - first + 0.5) * FRET;
  return (
    <g class={silent ? "fingertip silent" : "fingertip"}>
      <circle cx={xOf(string)} cy={y} r={9} />
      {finger !== "x" && (
        <text x={xOf(string)} y={y + 4.5}>
          {finger}
        </text>
      )}
    </g>
  );
}
interface DiagramProps {
  shape: string;
  fingers: string | undefined;
  name: string;
  /** Strings that should have rung and did not. */
  silent?: number[];
}
// TRLC-LINKS: REQ-SND-902
export function Diagram({ shape, fingers = "xxxxxx", name, silent = [] }: DiagramProps) {
  const frets = fretsOf(shape);
  const high = Math.max(...frets.map((f) => f ?? 0));
  const first = high > FRETS ? Math.min(...frets.map((f) => f || high)) : 1;
  const places = frets.map((fret, string) => ({
    string,
    fret,
    finger: fingers[string],
    silent: silent.includes(string),
  }));
  return (
    <svg class="chorddia" viewBox="0 0 132 124" role="img" aria-label={`${name}: ${shape}`}>
      {first === 1 ? (
        <path class="nut" d={`M${LEFT - 1} ${TOP - 1.5}H${LAST + 1}`} />
      ) : (
        <text class="pos" x={2} y={TOP + 16}>
          {first}
        </text>
      )}
      {LINES.map((y) => (
        <path key={y} class="fretline" d={`M${LEFT} ${y}H${LAST}`} />
      ))}
      {places.map((p) => (
        <path
          key={p.string}
          class={p.silent ? "string silent" : p.fret === null ? "string off" : "string"}
          d={`M${xOf(p.string)} ${TOP}V${TOP + FRETS * FRET}`}
          style={{ strokeWidth: 2.6 - p.string * 0.3 }}
        />
      ))}
      {places.map((p) => (
        <Above key={p.string} {...p} />
      ))}
      {places.map((p) => (
        <Finger key={p.string} {...p} first={first} />
      ))}
    </svg>
  );
}
