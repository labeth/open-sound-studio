// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// How a mark looks everywhere: a sign and a word, and a colour that only repeats them.
import type { Mark } from "../../lib/practice/mark.ts";
import type { Song } from "../../lib/practice/song.ts";

export type Sign = "right" | "early" | "late" | "wrong" | "missed" | "unsure";
const DRAWN: Record<Sign, string> = {
  right: "M3 8.5 6.5 12 13 4.5",
  early: "M13 8H3.5M7.5 4l-4 4 4 4",
  late: "M3 8h9.5M8.5 4l4 4-4 4",
  wrong: "M4 4l8 8M12 4l-8 8",
  missed: "M3.5 8h9",
  unsure: "M5.5 6a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2.9-1.2 1.8M8 12.8h.01",
};
export const WORDS: Record<Sign, string> = {
  right: "Right",
  early: "Early",
  late: "Late",
  wrong: "Wrong",
  missed: "Missed",
  unsure: "Not sure",
};
// TRLC-LINKS: REQ-SND-904
export function signOf({ verdict, timing }: Mark): Sign {
  return verdict === "right" && timing && timing !== "on time" ? timing : verdict;
}
// TRLC-LINKS: REQ-SND-904
export function SignMark({ sign, label }: { sign: Sign; label?: boolean }) {
  const spoken = label ? { role: "img" as const, "aria-label": WORDS[sign] } : { "aria-hidden": true };
  return (
    <svg class="sign" data-sign={sign} viewBox="0 0 16 16" {...spoken}>
      <path d={DRAWN[sign]} />
    </svg>
  );
}

const WORST: Sign[] = ["wrong", "missed", "late", "early", "unsure", "right"];
interface BarMapProps {
  song: Song;
  /** The mark of each note with the beat on which it was due. */
  marks: { at: number; sign: Sign }[];
  /** Bars that are chosen, and the one that is played now. */
  chosen: { from: number; to: number };
  now?: number;
}
/** The whole song in a row: one box for each bar with the worst thing that happened in it. */
// TRLC-LINKS: REQ-SND-904
export function BarMap({ song, marks, chosen, now }: BarMapProps) {
  const cells = Array.from({ length: song.bars }, (_, bar) => {
    const inside = marks.filter((m) => Math.floor(m.at / song.beats) === bar);
    // (the bar that is being played gets its sign when it is over)
    return { bar, sign: bar === now ? undefined : WORST.find((s) => inside.some((m) => m.sign === s)) };
  });
  return (
    <ol class="barmap" aria-label="Bars of the song" style={{ "--bars": song.bars }}>
      {cells.map(({ bar, sign }) => (
        <li
          key={bar}
          class={bar >= chosen.from && bar < chosen.to ? "" : "outside"}
          aria-current={bar === now ? "true" : undefined}
          data-sign={sign}
          title={`Bar ${bar + 1}${sign ? `: ${WORDS[sign]}` : ""}`}
        >
          <span>{bar + 1}</span>
          {sign && <SignMark sign={sign} label />}
        </li>
      ))}
      {song.sections.map((s) => (
        <li key={s.name} class="section" style={{ gridColumn: `${s.from + 1} / ${s.to + 1}` }}>
          <span class="cut">{s.name}</span>
        </li>
      ))}
    </ol>
  );
}
