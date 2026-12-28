// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Three short courses: a sound is built from almost nothing, one press after another, and each press is explained.
import type { SoundClass } from "../lib/ohx.ts";

/** What the course looks at to see whether a step is done. */
export interface Sight {
  /** The text of a definition; empty when there is none. */
  of: (name: string) => string;
  wire: boolean;
  inside: boolean;
  knobs: number;
}
export interface Step {
  /** What to do, and what it has done when it is done. */
  does: string;
  learned: string;
  /** What is marked in the page: the wire behind a part, a word, one of its ways, or a part. */
  behind?: string;
  word?: string;
  way?: string;
  part?: string;
  /** The slider to move, the number to make a knob of, a part to look into, or the way back out of it. */
  turn?: string;
  knob?: string;
  inside?: true;
  whole?: true;
  done: (s: Sight) => boolean;
}
export interface Course {
  what: string;
  icon: SoundClass;
  name: string;
  says: string;
  steps: Step[];
  /** What has been built, in one sentence. */
  end: string;
}
const has = (name: string) => (s: Sight) => s.of(name) !== "";
/** A definition is there and no longer has a number that it began with. */
const turned = (name: string, was: string) => (s: Sight) => has(name)(s) && !s.of(name).includes(was);

const FUZZ: Course = {
  what: "build-fuzz",
  icon: "drive",
  name: "Build a fuzz",
  says: "5 steps: too strong, cut off flat, and then tamed",
  steps: [
    {
      does: "Press the small wave after “Less bass”: it is the marked one.",
      behind: "Less bass",
      learned: "You can listen at every place like this. So far it is nearly your guitar as it came in.",
      done: (s) => s.wire,
    },
    {
      does: "A fuzz needs far too much. Press “Rougher”, hear “Cut it off flat”, and take it.",
      learned: "The wave is made much stronger and its tops are cut off flat. That edge is the buzz.",
      word: "Rougher",
      way: "Cut it off flat",
      done: has("cut_it_off_flat"),
    },
    {
      does: "In “Cut it off flat”, move the slider “Strength” up and down.",
      learned: "Up, more is cut off: more buzz, and longer notes. Down, less. Go on moving it as long as you like.",
      part: "cut_it_off_flat",
      turn: "Strength",
      done: turned("cut_it_off_flat", "*(30)"),
    },
    {
      does: "The top is too sharp now. Press “Darker” and take “Close a door”.",
      learned: "The sharpest part of the buzz is held back. Nearly every fuzz ends like that.",
      word: "Darker",
      way: "Close a door",
      done: has("close_a_door"),
    },
    {
      does: "In “Close a door”, press “Make a knob on the unit” beside “Holds back what is above”.",
      learned: "Turn it under “Controls”: the buzz gets dull and sharp again. On the unit it is a knob.",
      part: "close_a_door",
      knob: "Holds back what is above",
      done: (s) => s.knobs > 0,
    },
  ],
  end: "You have built a fuzz: too strong, cut off flat, and held back at the top.",
};
const ECHO: Course = {
  what: "build-echo",
  icon: "delay",
  name: "Build an echo",
  says: "5 steps: what comes out goes in again",
  steps: [
    {
      does: "Press “An echo”, hear “Echoes that fade”, and take it.",
      learned: "The sound is kept for a moment and comes again, each time quieter.",
      word: "An echo",
      way: "Echoes that fade",
      done: has("echoes"),
    },
    {
      does: "In “Echoes that fade”, move the slider “Comes later by”.",
      learned: "A short time makes it sound like a pipe, a long one like a valley.",
      part: "echoes",
      turn: "Comes later by",
      done: turned("echoes", "@(16000)"),
    },
    {
      does: "Now move the slider “How much comes back”.",
      learned: "This is how many echoes you hear. It cannot be turned up so far that they never end.",
      part: "echoes",
      turn: "How much comes back",
      done: turned("echoes", "*(0.45)"),
    },
    {
      does: "Press “Look inside”, and then the small wave after “Delay”.",
      learned: "This is what goes round. Follow the dashed line: it is made quieter and goes in again.",
      part: "echoes",
      inside: true,
      behind: "Delay",
      done: (s) => s.inside && s.wire,
    },
    {
      does: "Press “Whole sound” above the picture. Then choose “Echoes that fade”, and press “Make a knob on the unit” beside “Comes later by”.",
      learned: "Turn it under “Controls”: the echoes move apart. On the unit it is a knob.",
      part: "echoes",
      whole: true,
      knob: "Comes later by",
      done: (s) => s.knobs > 0,
    },
  ],
  end: "You have built an echo: a delay with a way back that gets quieter.",
};
const VOICE: Course = {
  what: "build-voice",
  icon: "synth",
  name: "Build a voice for the keys",
  says: "5 steps: from a bare buzz to a soft, wide tone",
  steps: [
    {
      does: "Press the small wave after “Make the tone”.",
      behind: "Make the tone",
      learned:
        "The key brings the pitch along. This part only buzzes at that pitch; the next one closes it after the key.",
      done: (s) => s.wire,
    },
    {
      does: "Press “Darker” and take “Close a door”.",
      learned: "A bare tone has too much top. What you hold back decides whether it is a trumpet or a flute.",
      word: "Darker",
      way: "Close a door",
      done: has("close_a_door"),
    },
    {
      does: "Press “Softer start” and take the way that you find there.",
      learned: "No new part this time: a number in “Follow the key” was turned. The tone now swells like a bow.",
      word: "Softer start",
      way: "Give the note more time to get loud",
      done: turned("follow_the_key", "adsr(0.005,"),
    },
    {
      does: "Press “A second voice” and take “The same tone, a little off”.",
      learned: "Two tones that are not quite the same beat against each other. That makes it wide.",
      word: "A second voice",
      way: "The same tone, a little off",
      done: has("a_tone_beside"),
    },
    {
      does: "Press “In a room” and take “A small room”.",
      learned: "The room stands behind all keys together, so it rings on when you let go.",
      word: "In a room",
      way: "A small room",
      done: has("small_room"),
    },
  ],
  end: "You have built a voice: a tone, held back, opened slowly, doubled, and put in a room. Press “Keyboard” in the bar below and play it.",
};
export const COURSES: Course[] = [FUZZ, ECHO, VOICE];
