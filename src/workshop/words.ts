// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The small parts of a program in plain words: what each does, what to expect, and what it is good for.
import { INSTRUMENT } from "./instwords.ts";
import { LIKE, OURS } from "./libwords.ts";
import type { Tree } from "./tree.ts";

export interface Word {
  name: string;
  /** What it does, for somebody who has never written a program. */
  says: string;
  /** What to expect of it in a sound. */
  hear: string;
  /** What makes something new of it. */
  use?: string;
}
/** What a number in the brackets of a part means, and where it can sensibly go. */
export interface Take {
  name: string;
  /** What a knob of it is called on the unit, where there is room for twelve letters. */
  knob: string;
  unit?: string;
  lo: number;
  hi: number;
  /** Equal steps to the ear are equal factors: a frequency, a time. */
  log?: true;
  whole?: true;
  /** How many of what the code counts one of these is: 48 samples are a millisecond. */
  per?: number;
  /** What is heard at the two ends. */
  low: string;
  high: string;
  /** What it is for, when nothing is said of its ends. */
  about?: string;
  /** The words for its steps, from the lowest, where a number says nothing. */
  steps?: string[];
}
// TRLC-LINKS: REQ-SND-968
function word(name: string, ...[says, hear, use]: [string, string, string?]): Word {
  return { name, says, hear, use };
}

const ADD = word(
  "Add",
  "Puts what comes in together into one sound. A number moves the whole wave up or down.",
  "Both sounds at once. Two equal sounds together are 6 dB louder.",
  "Add a small number to a sound before it is bent, and its two halves bend differently: a rounder distortion.",
);
const TIMES = word(
  "Set the strength",
  "Makes the wave higher or lower. 2 is twice as high, 0.5 half as high, 0 is silence.",
  "Louder above 1, quieter below 1. Multiplied by another tone, a sound becomes a bell or a robot.",
  "Let a slow wave set the strength of a sound, and it trembles. Let the sound set its own, and it jumps up an octave.",
);
const LIMIT_LOW = word(
  "The smaller one",
  "Lets the smaller of two values through. With a number it is a lid: nothing gets above it.",
  "The tops of the wave are cut off flat: hard, buzzing distortion.",
  "A lid on one half of the wave only sounds hollow and rough.",
);
const LIMIT_HIGH = word(
  "The larger one",
  "Lets the larger of two values through. With a number it is a floor: nothing gets below it.",
  "The lower half of the wave is cut off flat.",
);
const MIX = word(
  "Mix with the untouched sound",
  "Puts the guitar as it came in back beside the effect. The knob Mix says how much of each is heard.",
  "At Mix 0 the effect is gone, at 100 only the effect is left.",
);
const COMPARE = word(
  "Compare",
  "Asks a question of every sample and answers with 1 for yes or 0 for no.",
  "Nothing by itself: a switch for other parts. Of a sound it makes a square wave.",
  "Ask whether a sound is above 0, and you have a square wave an instrument can be made of.",
);
const DELAY = word(
  "Delay",
  "Keeps the sound and gives it out later. The time is counted in samples: 48 000 of them are one second.",
  "Alone only later. Beside the sound itself: below 20 ms a colour, above 50 ms an echo.",
  "Move the time slowly and the pitch bends.",
);
const SHAPE = (says: string) =>
  word("Bend the tops", says, "Quiet sound stays as it is, loud sound gets full and rough.");
const CHOOSE = word(
  "Choose",
  "Has a switch and several inputs. The switch says which of them comes out.",
  "One sound or the other, with a click if you switch while it sounds.",
);
const SIGNS: Record<string, Word> = {
  ...{ "+": ADD, "*": TIMES, "@": DELAY, min: LIMIT_LOW, max: LIMIT_HIGH, select2: CHOOSE, select3: CHOOSE },
  ...{ "<": COMPARE, ">": COMPARE, "<=": COMPARE, ">=": COMPARE, "==": COMPARE, "!=": COMPARE },
  "-": word(
    "Subtract",
    "Takes the second from the first. It shows what is different between two sounds.",
    "Silence when both are the same. A sound without its bass is the sound minus its bass.",
  ),
  "/": word("Divide", "Divides the first by the second. By 2 it is half as loud.", "Quieter, for a number above 1."),
  "%": word(
    "Remainder",
    "What is left after dividing. A number that only counts up starts again from 0.",
    "A counter becomes a saw wave.",
  ),
  abs: word(
    "Fold up",
    "Turns the lower half of the wave upwards: every minus becomes a plus.",
    "An octave higher and rough.",
    "With Smooth behind it, it says how loud the sound is.",
  ),
  tanh: SHAPE("Presses large values together, softly: they come close to 1 and never reach it."),
  sin: word("Sine", "Bends a rising line into the roundest of all waves.", "A pure tone, like a tuning fork."),
  floor: word(
    "Whole steps",
    "Rounds down to a whole number: a line becomes a staircase.",
    "Coarse and digital, like an old game.",
  ),
  "^": word("To the power of", "Multiplies a number by itself so many times.", "Loud and quiet move further apart."),
  _: word("A plain wire", "Lets everything through as it is.", "No change."),
  mem: word(
    "One sample later",
    "Keeps one value and gives it out at the next sample.",
    "Nothing by itself. Added to the sound itself it takes away a little treble.",
  ),
  rdtable: word(
    "Table",
    "A list of numbers that is read at any place.",
    "Read in a circle it is a tone: the list is its wave.",
  ),
  attach: word("Take along", "Lets the first through, and makes sure the second is worked out too.", "No change."),
  int: word("Whole number", "Cuts off what stands behind the point.", "Of a sound, almost nothing is left."),
};
/** Functions of the libraries. */
const LIBRARY: Record<string, Word> = {
  "os.osc": word(
    "Round tone",
    "Makes a tone by itself, with the roundest of all waves: a sine. Its number says how many times a second.",
    "Soft and pure, like a flute without breath or a tuning fork.",
    "Below 20 times a second you do not hear it as a tone: use it to move something else.",
  ),
  "os.sawtooth": word(
    "Bright tone",
    "Makes a tone by itself, with a wave like the teeth of a saw. Its number says how many times a second.",
    "Buzzing and full, like strings or brass. It has all the overtones, so there is much to take away from it.",
    "Two of them, a little out of tune with each other, sound large.",
  ),
  "os.square": word(
    "Hollow tone",
    "Makes a tone by itself that only jumps between up and down. Its number says how many times a second.",
    "Hollow and woody, like a clarinet or an old game.",
    "One an octave below another tone makes that one fat.",
  ),
  "os.triangle": word(
    "Soft tone",
    "Makes a tone by itself that goes up and down in straight lines.",
    "Close to the round tone, with a little more edge.",
  ),
  "no.noise": word(
    "Noise",
    "Makes a new random value for every sample.",
    "Hiss, like wind or a cymbal. It has no pitch.",
    "A very short piece of it at the start of a note sounds like a hammer or breath.",
  ),
  "fi.lowpass": word(
    "Take away the top",
    "Lets the low part of a sound through and holds the high part back.",
    "Darker and softer, as if somebody closes a door.",
    "Move its limit while a note sounds, and it says “wow”.",
  ),
  "fi.resonlp": word(
    "Take away the top, and sing",
    "Holds back what is above its edge, and makes the tones at the edge itself stronger.",
    "A narrow voice, like “wow” when the edge moves.",
    "Let something move the edge: that is a wah.",
  ),
  "fi.highpass": word(
    "Take away the bottom",
    "Lets the high part of a sound through and holds the low part back.",
    "Thinner and clearer, like a small radio.",
    "In front of a part that bends the wave it keeps the bass from getting muddy.",
  ),
  "fi.peak_eq": word(
    "Raise or lower a middle part",
    "Makes one range of the sound louder or quieter and leaves the rest.",
    "Around 500 it is the body, around 3000 the bite.",
  ),
  "fi.low_shelf": word(
    "Raise or lower the bottom",
    "Makes everything below a limit louder or quieter.",
    "Fuller, or thinner.",
  ),
  "fi.high_shelf": word(
    "Raise or lower the top",
    "Makes everything above a limit louder or quieter.",
    "Brighter, or duller.",
  ),
  "en.adsr": word(
    "Loudness of a note",
    "Follows the key: it goes up when the key goes down, stays while it is held, and goes back to 0 when it is released.",
    "Nothing by itself. Multiplied with a tone it gives the note its beginning and its end.",
    "Let it move the limit of a filter instead: then the colour of the tone follows the key.",
  ),
  "ba.semi2ratio": word(
    "Half tones to a factor",
    "Turns a number of half tones into a number to multiply a pitch by: 12 becomes 2, an octave.",
    "Nothing by itself: it is a number.",
  ),
  "re.mono_freeverb": word(
    "Room",
    "Many short echoes that go in circles until they are too quiet to hear.",
    "The sound is no longer close to you but in a room.",
  ),
  "ef.transpose": word(
    "Move the pitch",
    "Plays the sound again in small pieces, faster or slower, so that it comes out higher or lower.",
    "The same notes, some steps higher or lower, with a slight wobble.",
  ),
  "co.compressor_mono": word(
    "Even out",
    "Turns the loud moments down, so that loud and quiet come closer together.",
    "Notes keep their level longer, and quiet ones come forward.",
  ),
  "fx.insert": MIX,
  "fx.insert1": MIX,
  "fx.blend": MIX,
  "fx.blend1": MIX,
  "fx.lifted": MIX,
  "fx.lifted1": MIX,
  "fx.direct": MIX,
  "gl.cabinet": word(
    "Box and microphone",
    "The loudspeaker stands in a wooden box, and a microphone in front of it. Where it stands changes the sound.",
    "Darker and rounder than the bare amplifier. Close by there is more bass, from the side less treble.",
    "Turn the angle of the microphone and listen to the edge of the sound.",
  ),
  "gl.out": word(
    "Level",
    "Brings the wave back to its middle and sets how loud the whole is.",
    "Only the loudness changes.",
  ),
  "gl.gate": word(
    "Noise gate",
    "Watches how loud the guitar is, and closes when it is nearly silent.",
    "No hum between the notes. Set too high, it cuts off their ends.",
  ),
  "in.envelope": word(
    "Course of a note",
    "Four knobs: the time to get loud, the time to fall back, the level while the key is held, and the time to fade.",
    "Nothing by itself: the parts behind it open and close the note with it.",
  ),
  "in.ensemble": word(
    "Several at once",
    "Adds copies of the sound that sway a little in pitch, to the left and to the right.",
    "Wide and soft, as when many play the same.",
  ),
  "gl.upX": word(
    "Finer steps",
    "Doubles the number of samples, so that what is bent next gets no false tones.",
    "No change by itself.",
  ),
  "gl.dnX": word(
    "Back to normal steps",
    "Takes the extra samples away again, with all that is too high to hear.",
    "No change by itself.",
  ),
  "gl.gainX": word(
    "Push",
    "Multiplies: it pushes the sound into what comes next.",
    "Louder. How hard the next part has to bend depends on this.",
  ),
  "gl.asymX": word(
    "Bend the tops",
    "Large values are pressed together, softly. The upper and the lower half have a limit each.",
    "Quiet notes stay clean, loud ones get rough and full. With two different limits it is rounder and warmer.",
    "Make one limit very small and it splutters.",
  ),
  "fx.dcblock": word(
    "Remove the offset",
    "Brings the middle of the wave back to 0. A wave that is bent on one side has moved away from it.",
    "No change you can hear. Without it the next parts bend the wrong half, and it clicks at the end of a note.",
  ),
  "fx.db": word(
    "dB to a factor",
    "Turns decibels into a number to multiply by: 0 dB is 1, 6 dB is 2, -20 dB is 0.1.",
    "Nothing by itself: it is a number.",
  ),
  "fx.svfg": word(
    "Filter",
    "Splits the sound into its low, its middle and its high part.",
    "Only the part that is let through is heard.",
  ),
  "fx.bound2": word(
    "Safety stop",
    "Stops the sound at a height that is far above normal.",
    "No change, until a loop grows without an end: then it holds it.",
  ),
  "fx.hopped": word(
    "Delay that can be moved",
    "Gives the sound out later. When the time changes it fades to the new place, without a click.",
    "The same sound, a moment later.",
  ),
  "fx.smo": word(
    "Smooth",
    "Lets a number go to its new value in a few milliseconds and not in a jump.",
    "No more crackle when a knob is turned.",
  ),
};
/** What Faust itself calls by the same name in its libraries. */
export const SAME: Record<string, string> = {
  "ma.tanh": "tanh",
  "si.smoo": "fx.smo",
  "fi.dcblocker": "fx.dcblock",
  "de.delay": "@",
  "de.fdelay": "@",
  "ba.db2linear": "fx.db",
};
const FORMS: Partial<Record<Tree["t"], Word>> = {
  before: SIGNS.mem,
  repeat: word(
    "The same several times",
    "Makes copies of a part and joins them: in a row, side by side, or added.",
    "Depends on what is repeated.",
  ),
  control: word("Knob", "A number that you turn on the unit.", "What it changes is what it is joined to."),
  number: word("Number", "Always the same value.", "Nothing: a number that stands still makes no sound."),
  function: word(
    "A small formula",
    "Works out what goes on from all that comes in. The formula stands in the code.",
    "Listen before and after it.",
  ),
  cases: word("One of several", "What it is depends on the number that it is handed.", "Listen before and after it."),
  minus: word("Turned over", "Up becomes down.", "The same sound. Added to the sound as it was, there is silence."),
};
type Ends = [low: string, high: string];
/** Its name and that of its knob, its range, what is heard at the ends, and more of it. */
type Told = [[name: string, knob: string], [lo: number, hi: number], Ends, Partial<Take>?];
// TRLC-LINKS: REQ-SND-955
function take(...[[name, knob], [lo, hi], [low, high], more = {}]: Told): Take {
  return { name, knob, lo, hi, low, high, ...more };
}
const HZ = { unit: "Hz", log: true } as const;
const SECONDS = { unit: "s", log: true } as const;
/** Times that Faust counts in samples, of which the unit has 48 in a millisecond. */
const MS = { unit: "ms", log: true, per: 48 } as const;
const TONE = [take(["Pitch", "Pitch"], [20, 5000], ["a slow beat, no tone", "a high whistle"], HZ)];
const STEEP = (what: string) =>
  take(["How sharp the limit is", "Sharpness"], [1, 6], [`${what} fades away`, `${what} is cut off`], { whole: true });
const LEVEL = take(["Louder or quieter by", "Lift"], [-18, 18], ["much quieter", "much louder"], { unit: "dB" });
const SHARE = (name: string, knob: string, ends: Ends) => take([name, knob], [0, 1], ends);
/** What the numbers in the brackets of a part are, in their order. */
const TAKES: Record<string, Take[]> = {
  "+": [take(["Adds", "Add"], [-1, 1], ["moves it down", "moves it up"])],
  "-": [take(["Takes away", "Take away"], [-1, 1], ["moves it up", "moves it down"])],
  "*": [take(["Strength", "Strength"], [0.01, 100], ["almost silent", "a hundred times as strong"], { log: true })],
  "/": [take(["Divided by", "Divide"], [0.1, 30], ["ten times as strong", "almost silent"], { log: true })],
  "@": [take(["Comes later by", "Time"], [1, 1000], ["at once", "a second later"], MS)],
  min: [take(["Never above", "Ceiling"], [0.01, 1], ["cut off flat", "left as it is"], { log: true })],
  max: [take(["Never below", "Floor"], [-1, -0.01], ["left as it is", "cut off flat"])],
  select2: [take(["Switch", "Switch"], [0, 1], ["the first", "the second"], { whole: true })],
  "os.osc": TONE,
  "os.sawtooth": TONE,
  "os.square": TONE,
  "os.triangle": TONE,
  "fi.lowpass": [STEEP("the top"), take(["Holds back what is above", "Limit"], [100, 12000], ["dark", "bright"], HZ)],
  "fi.resonlp": [
    take(["Edge", "Edge"], [100, 8000], ["dark", "bright"], HZ),
    take(["How much it sings", "Singing"], [0.7, 12], ["smooth", "it whistles"], { log: true }),
    take(["Strength", "Strength"], [0, 2], ["silent", "strong"]),
  ],
  "fi.highpass": [
    STEEP("the bottom"),
    take(["Holds back what is below", "Lower limit"], [20, 2000], ["full", "thin"], HZ),
  ],
  "fi.peak_eq": [
    LEVEL,
    take(["In the middle of", "Middle"], [80, 8000], ["the body", "the edge"], HZ),
    take(["Width of the range", "Width"], [20, 4000], ["one place only", "nearly everything"], HZ),
  ],
  "fi.low_shelf": [LEVEL, take(["Below", "Below"], [50, 1000], ["only the lowest", "half of the sound"], HZ)],
  "fi.high_shelf": [LEVEL, take(["Above", "Above"], [1000, 10000], ["half of the sound", "only the air"], HZ)],
  "en.adsr": [
    take(["Time to get loud", "Attack"], [0.001, 3], ["at once, like a hammer", "slowly, like a bow"], SECONDS),
    take(["Time to fall back", "Decay"], [0.01, 3], ["a short tick", "slowly"], SECONDS),
    SHARE("Level while the key is held", "Sustain", ["it dies away", "it stays loud"]),
    take(["Time to fade after the key", "Release"], [0.005, 6], ["stops at once", "rings on"], SECONDS),
  ],
  "re.mono_freeverb": [
    take(["How long it rings", "Room"], [0, 0.95], ["a small room", "a hall"]),
    SHARE("How long the top rings", "Top rings", ["dark walls", "hard walls"]),
    SHARE("How dull it is", "Dullness", ["bright", "dull"]),
  ],
  "ef.transpose": [
    take(["Length of the pieces", "Length"], [5, 170], ["rough", "smeared"], MS),
    take(["Overlap of the pieces", "Overlap"], [1, 85], ["choppy", "smooth"], MS),
    take(["Half tones up or down", "Half tones"], [-24, 24], ["two octaves lower", "two octaves higher"]),
  ],
  "fx.db": [take(["Level", "Level"], [-40, 40], ["very quiet", "very loud"], { unit: "dB" })],
};
/** In a loop a factor of 1 or more grows without an end, so there it stays below. */
export const AGAIN = take(["How much comes back", "Again"], [0, 0.95], ["only once", "again and again"]);
// TRLC-LINKS: REQ-SND-955, REQ-SND-968
export function takesIn(code: string, looped = false): Take[] {
  if (looped && code === "*") return [AGAIN];
  return TAKES[SAME[code] ?? code] ?? [];
}
/** The way back is no box, so it is explained at its wire. */
export const LOOP_WORDS = word(
  "The way back",
  "What comes out here goes in again at the start. That is how one echo makes the next.",
  "When each round is quieter than the one before, it fades. When it is not, it never ends.",
);
// TRLC-LINKS: REQ-SND-968
export function wordOf(x: Tree, code: string): Word | null {
  const like = LIKE[code] ?? code;
  const written = x.t === "infix" ? x.op : (SAME[like] ?? like);
  const known: Record<string, Word | undefined> =
    x.t === "infix" ? SIGNS : { ...SIGNS, ...LIBRARY, ...OURS, ...INSTRUMENT };
  return known[written] ?? FORMS[x.t] ?? null;
}
// TRLC-LINKS: REQ-SND-968
export function nameOf(x: Tree, code: string): string | null {
  const known = wordOf(x, code)?.name;
  if (known) return known;
  // a function of a library: the name it has there
  const own = /^[a-z]\w*\.(\w+)$/i.exec(code)?.[1];
  return own ? own.replace(/_/g, " ") : null;
}
