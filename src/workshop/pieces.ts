// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Small parts of Faust that can be put on a wire, and the words of the ear that ask for them. Each takes one
// signal and gives one. The text of each belongs to the player's program from the moment it is put in.
import type { KeyGift } from "./keys.ts";
import type { Mover } from "./movers.ts";
import type { Wish } from "./ways.ts";

export interface Piece {
  /** What the button says, and the name in the code. */
  name: string;
  slug: string;
  /** One sentence, which is also the comment in the code. */
  says: string;
  code: string;
  /** On the wire; behind all keys of an instrument; or on the tone, before the key closes it. */
  at: "wire" | "keys" | "tone";
  /** What it uses of the key. */
  needs?: KeyGift;
  /** One of its numbers does not stand still: what it is called, and what moves it. */
  moved?: { what: string; by: Mover };
}
// TRLC-LINKS: REQ-SND-953
function piece(
  ...[name, slug, [says, code], more = {}]: [string, string, [says: string, code: string], Partial<Piece>?]
): Piece {
  return { name, slug, says, code, at: "wire", ...more };
}
const TONE = { at: "tone", needs: "freq" } as const;
const KEYS = { at: "keys" } as const;
export const PIECES = {
  closeDoor: piece("Close a door", "close_a_door", [
    "Holds back the high part of the sound, as if a door closes.",
    "fi.lowpass(2, 900)",
  ]),
  lessBite: piece("Take out the bite", "take_out_the_bite", [
    "Makes only the range quieter in which a guitar bites.",
    "fi.peak_eq(-14, 3000, 3000)",
  ]),
  sparkle: piece("Lift the top", "lift_the_top", [
    "Makes the top louder, where strings and picks sparkle.",
    "fi.high_shelf(8, 2000)",
  ]),
  thin: piece("Take away the bottom", "take_away_the_bottom", [
    "Holds back the low part, so that the top comes forward.",
    "fi.highpass(2, 500)",
  ]),
  warmth: piece("Press it softly", "press_it_softly", [
    "Pushes the sound against a soft ceiling. Loud moments get rough, quiet ones stay.",
    "*(12) : ma.tanh : *(0.2)",
  ]),
  fuzz: piece("Cut it off flat", "cut_it_off_flat", [
    "Makes the sound much stronger and cuts its tops off flat, which buzzes.",
    "*(30) : max(-0.15) : min(0.15)",
  ]),
  body: piece("Lift the bottom", "lift_the_bottom", [
    "Makes the low part louder, where the body of a guitar sounds.",
    "fi.low_shelf(9, 250)",
  ]),
  bass: piece("Thicken the bass", "thicken_the_bass", [
    "Adds a pressed copy of the low part, which makes the bass dense.",
    "_ <: _, (fi.lowpass(2, 250) : *(6) : ma.tanh : *(0.15)) :> _",
  ]),
  double: piece("Play it twice", "play_it_twice", [
    "Adds the same sound again a blink later, as if two people play.",
    "_ <: _, @(960) :> *(0.7)",
  ]),
  echo: piece(
    "Echoes that fade",
    "echoes",
    ["What comes out goes in again a little later, each time quieter.", "+ ~ (@(16000) : *(0.45))"],
    KEYS,
  ),
  slap: piece(
    "One short echo",
    "one_echo",
    ["Adds the sound once more, a moment later.", "_ <: _, (@(5300) : *(0.6)) :> _"],
    KEYS,
  ),
  farEcho: piece(
    "Echoes that get darker",
    "dark_echoes",
    [
      "Each echo is quieter and darker than the one before it, as if it comes from far away.",
      "+ ~ (@(21000) : fi.lowpass(1, 1500) : *(0.6))",
    ],
    KEYS,
  ),
  room: piece(
    "A small room",
    "small_room",
    [
      "Adds many short echoes, as the walls of a room do.",
      "_ <: *(0.8), (re.mono_freeverb(0.4, 0.5, 0.5, 0) : *(0.35)) :> _",
    ],
    KEYS,
  ),
  hall: piece(
    "A large hall",
    "large_hall",
    [
      "Adds echoes that ring on for seconds, as in a church.",
      "_ <: *(0.7), (re.mono_freeverb(0.95, 0.5, 0.3, 0) : *(0.12)) :> _",
    ],
    KEYS,
  ),
  tremble: piece("Let it tremble", "let_it_tremble", [
    "Makes it louder and quieter, again and again.",
    "*(0.6 + 0.4 * os.osc(5))",
  ]),
  sweep: piece("Open and close it", "open_and_close", [
    "Moves the limit that holds back the top slowly up and down.",
    "fi.lowpass(2, 1500 + 1200 * os.osc(0.4))",
  ]),
  wah: piece(
    "Automatic wah",
    "automatic_wah",
    ["A narrow filter opens when you play hard, and closes when the note fades.", "fi.resonlp(900, 4, 0.7)"],
    { moved: { what: "Edge", by: "hard" } },
  ),
  shimmer: piece("Let the pitch sway", "let_it_sway", [
    "Adds the same sound with a pitch that sways a little, as if several people play.",
    "_ <: _, de.fdelay(2048, 600 + 200 * os.osc(0.7)) :> *(0.7)",
  ]),
  swell: piece("Fade in every note", "fade_in_every_note", [
    "Opens slowly when a note begins, so that the pick is not heard, as with a bow.",
    "_ <: _, (an.amp_follower_ar(0.2, 0.05) : *(15) : min(1)) : *",
  ]),
  evenOut: piece("Even it out", "even_it_out", [
    "Turns loud moments down and everything up, so that a note keeps its level longer.",
    "co.compressor_mono(6, -36, 0.005, 0.3) : *(4)",
  ]),
  below: piece("One octave below", "one_octave_below", [
    "Adds the same notes an octave lower.",
    "_ <: _, ef.transpose(2048, 1024, -12) :> *(0.7)",
  ]),
  fifth: piece("A fifth above", "a_fifth_above", [
    "Adds the same notes seven half tones higher, which sounds wide and strong.",
    "_ <: _, (ef.transpose(2048, 1024, 7) : *(0.8)) :> *(0.7)",
  ]),
  toneBelow: piece(
    "A tone an octave below",
    "a_tone_below",
    ["Adds a second, hollow tone an octave lower. The key gives its pitch, too.", "+(os.square(freq * 0.5) * 0.6)"],
    TONE,
  ),
  toneBeside: piece(
    "The same tone, a little off",
    "a_tone_beside",
    [
      "Adds a second tone that is a little out of tune, so that the two beat against each other.",
      "+(os.sawtooth(freq * 1.006))",
    ],
    TONE,
  ),
  toneFifth: piece(
    "A tone a fifth above",
    "a_tone_above",
    ["Adds a second tone seven half tones higher.", "+(os.sawtooth(freq * 1.5) * 0.6)"],
    TONE,
  ),
  quieter: piece("Half as strong", "half_as_strong", ["Makes the wave half as high.", "*(0.5)"]),
  louder: piece("Twice as strong", "twice_as_strong", ["Makes the wave twice as high.", "*(2)"]),
} satisfies Record<string, Piece>;

/** The words of the ear, in the order in which they are offered. */
export const WISHES: Wish[] = [
  {
    word: "Darker",
    turns: [{ of: "fi.lowpass", nth: 1, times: 0.4, name: "Hold back more of the top" }],
    pieces: ["closeDoor", "lessBite"],
  },
  {
    word: "Brighter",
    turns: [{ of: "fi.lowpass", nth: 1, times: 2.5, name: "Let more of the top through" }],
    pieces: ["sparkle", "thin"],
  },
  { word: "Rougher", pieces: ["warmth", "fuzz"] },
  { word: "Fuller", pieces: ["body", "bass"] },
  { word: "An echo", pieces: ["echo", "slap", "farEcho"] },
  { word: "In a room", pieces: ["room", "hall"] },
  { word: "Moving", pieces: ["wah", "tremble", "sweep", "shimmer"] },
  {
    word: "Softer start",
    for: "instrument",
    turns: [{ of: "en.adsr", nth: 0, times: 12, least: 0.12, name: "Give the note more time to get loud" }],
    pieces: [],
  },
  { word: "Softer start", for: "effect", pieces: ["swell"] },
  {
    word: "Longer",
    for: "instrument",
    turns: [{ of: "en.adsr", nth: 3, times: 5, least: 1.5, name: "Let the note fade more slowly" }],
    pieces: [],
  },
  { word: "Longer", for: "effect", pieces: ["evenOut"] },
  { word: "A second voice", for: "instrument", pieces: ["toneBelow", "toneBeside", "toneFifth"] },
  { word: "A second voice", for: "effect", pieces: ["below", "fifth", "double"] },
  { word: "Quieter", loudness: true, pieces: ["quieter"] },
  { word: "Louder", loudness: true, pieces: ["louder"] },
];
