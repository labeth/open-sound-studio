// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The parts of our own sound library (library/lib) in plain words. A program calls these files gl, fx and in.
import type { Word } from "./words.ts";

// TRLC-LINKS: REQ-SND-968
export function word(...[name, says, hear, use]: [name: string, says: string, hear: string, use?: string]): Word {
  return { name, says, hear, use };
}
const TONE_CONTROLS = word(
  "Bass, middle, treble",
  "The three tone controls of a guitar amplifier. They hang together: each also moves the others a little.",
  "Even with all three in the middle it takes something out of the middle of the sound.",
);
const NO_CHANGE = "No change by itself.";
export const OURS: Record<string, Word> = {
  "gl.softlimX": word(
    "Press the tops softly",
    "Pushes the wave against a soft ceiling, above and below alike.",
    "Quiet notes stay clean, loud ones get rough and full.",
  ),
  "gl.hardlimX": word(
    "Cut the tops off",
    "Cuts the wave off flat at a fixed height, above and below alike.",
    "Hard, buzzing distortion.",
  ),
  "gl.crossX": word(
    "Swallow what is quiet",
    "Holds the wave back where it is close to nothing, and lets the high swings through.",
    "Rough and starved: notes splutter and break off as they fade.",
  ),
  "gl.absX": word(
    "Fold it up",
    "Turns the lower half of the wave over, so that it swings twice as often.",
    "An octave higher, and rough.",
  ),
  "gl.meanX": word("Keep in step", "Waits as long as the part beside it, so that the two still fit.", NO_CHANGE),
  "gl.wiresX": word("A plain wire", "Lets everything through as it is.", "No change."),
  "gl.addX": word("Add", "Puts two sounds together into one.", "Both at once."),
  "gl.coupleX": word(
    "Keep the lowest out",
    "Holds the lowest notes back. A very strong note chokes it for a moment, as in a valve amplifier.",
    "Tighter bass. Hit hard, it can splutter.",
  ),
  "gl.triodeX": word(
    "Small valve",
    "Bends the wave as a valve does: one half earlier and harder than the other.",
    "Warm at first. The stronger the sound goes in, the rougher it gets.",
  ),
  "gl.stageX": word(
    "Valve with its filters",
    "Holds back the lowest notes and bends the wave as a valve does. Then it takes off the sharpest top.",
    "Rougher and fuller. Each of them in a row adds more.",
  ),
  "gl.inputX": word(
    "First valve",
    "The valve that the guitar goes into. It gives the bottom a little less than the rest.",
    "Clean when you play softly, warm when you hit hard.",
  ),
  "gl.followerX": word(
    "Round one side",
    "Presses the upper half of the wave a little, and leaves the lower one.",
    "A touch rounder.",
  ),
  "gl.masterX": word(
    "Master volume",
    "Sets how hard the power amp is pushed.",
    "Louder, and rougher when it is far up.",
  ),
  "gl.presenceX": word("Presence", "Sends more of the top into the power amp.", "Closer and sharper."),
  "gl.powerX": word(
    "Strong valve",
    "The power amp. It bends strong notes, and gives way a little when they last.",
    "Loud notes are squeezed at first and then bloom.",
  ),
  "gl.pushpullX": word(
    "Pair of strong valves",
    "The power amp: one valve for each half of the wave. It gives way a little under loud notes.",
    "Full and firm. Loud notes are squeezed at first and then bloom.",
  ),
  "gl.trafo": word(
    "Output transformer",
    "Holds back the lowest notes, and more of them the stronger they are.",
    "Tighter bass, as the heavy transformer in a valve amplifier makes it.",
  ),
  "gl.load": word(
    "Pull of the speaker",
    "Lifts the low note at which a speaker swings by itself, and the top.",
    "More body and more top.",
  ),
  "gl.stackClean": TONE_CONTROLS,
  "gl.stackLead": TONE_CONTROLS,
  "gl.stackEarly": TONE_CONTROLS,
  "gl.stackCrunch": TONE_CONTROLS,
  "gl.stackChime": TONE_CONTROLS,
  "gl.stackModern": TONE_CONTROLS,
  "gl.stackLoud": TONE_CONTROLS,
  "gl.lo1": word(
    "Tilt low against high",
    "Gives everything below a limit another strength than everything above it.",
    "Fuller and darker, or thinner and brighter.",
  ),
  "fx.out2": word("Level", "Sets how loud the whole is, left and right.", "Only the loudness changes."),
  "fx.cut2": word(
    "Trim both ends",
    "Holds back the lowest and the highest part, left and right.",
    "The effect stands behind the sound and does not hiss or boom.",
  ),
  "fx.predelay": word(
    "Wait first",
    "Lets the sound out a moment later.",
    "The room answers later, so the notes themselves stay clear.",
  ),
  "fx.mono": word("Left and right in one", "Makes one sound of two.", "The same from both sides."),
  "fx.drymono": word(
    "One copy for the effect",
    "Lets left and right through, and makes one sound of the two for the effect.",
    NO_CHANGE,
  ),
  "fx.evened": word(
    "Keep it as loud",
    "Compares the loudness before and after what is in it, and makes up for the difference.",
    "The effect changes the tone and not the volume.",
  ),
  "fx.ducked": word(
    "Step back while you play",
    "Turns the effect down as long as you play, and up again in the gaps.",
    "The notes are clear, and the effect comes behind them.",
  ),
  "fx.stereowidth": word("Width", "Moves left and right closer together or further apart.", "Narrower or wider."),
  "fx.dli": word("Wait", "Gives the sound out later.", "The same sound, a moment later."),
  "fx.dll": word("Wait", "Gives the sound out later.", "The same sound, a moment later."),
  "fx.dls": word("Wait", "Gives the sound out later.", "The same sound, a moment later."),
  "fx.dlc": word(
    "Wait, and sway",
    "Gives the sound out later. The time may move, which bends the pitch.",
    "The same sound, a moment later.",
  ),
  "fx.echo": word(
    "Echoes that fade",
    "What comes out goes in again a little later, each time quieter.",
    "One echo after another.",
  ),
  "fx.cleanecho": word(
    "Echoes that fade",
    "What comes out goes in again a little later, each time quieter.",
    "One echo after another.",
  ),
  "fx.diff4": word(
    "Smear it a little",
    "Sends the sound through four short loops, which spread every click over a moment.",
    "Softer starts. A room behind it sounds smooth and not like single echoes.",
  ),
  "fx.apd": word("Smear it a little", "A short loop that spreads every click over a moment.", "Softer starts."),
  "fx.split8": word("Share it out to 8", "Sends left and right to eight paths in turn.", NO_CHANGE),
  "fx.join8": word("Eight become two", "Puts eight paths together again, half of them left and half right.", NO_CHANGE),
  "fx.bus": word("Plain wires", "Lets everything through as it is.", "No change."),
  "fx.tank8": word(
    "Tail of the room",
    "Eight delays that feed one another until they are too quiet to hear.",
    "The sound rings on, as between walls.",
  ),
  "fx.early": word(
    "First echoes of the walls",
    "A handful of single echoes, very close together.",
    "You hear how large the room is, before it begins to ring.",
  ),
  "fx.hold": word(
    "Hold for a moment",
    "Keeps one value until it is told to take the next.",
    "Coarse and digital, like an old game.",
  ),
  "fx.record": word("Onto tape", "Presses strong moments softly, as a tape does.", "A little rounder and denser."),
  "fx.pshift": word(
    "Move the pitch",
    "Plays the sound again in small pieces, faster or slower.",
    "The same notes, higher or lower.",
  ),
  "fx.ladder": word(
    "Singing filter",
    "Takes away the top, and lifts what is just at its limit.",
    "Darker. With a lot of lift it whistles along.",
  ),
};
/** What does the same work as a part of Faust's own libraries, but is handed other numbers. */
export const LIKE: Record<string, string> = Object.fromEntries(
  Object.entries({
    "fi.lowpass": "gl.lp1 gl.lpX gl.lpq gl.lpqX fx.lp1 fx.lp1c fx.lp2 fx.lpq in.lp1c in.lp2",
    "os.sawtooth": "in.saw in.saw_from",
    "os.osc": "in.osc in.osc0",
    "os.triangle": "in.tri",
    "no.noise": "in.noise",
    "fi.highpass": "gl.hp1 gl.hpX gl.hpq gl.hpqX fx.hp1 fx.hp2 in.hp1c",
    "fi.peak_eq": "gl.bell gl.belldb gl.bellX fx.bell",
    "fi.low_shelf": "gl.loshelf gl.loshelfX",
    "fi.high_shelf": "gl.hishelf gl.hishelfX",
    "fx.dcblock": "gl.dcblock in.dcblock",
    "fx.insert": "fx.wmix2 fx.raised",
    "gl.lo1": "gl.loX fx.lo1 gl.bypassX",
    "fx.evened": "fx.evened1",
    "fx.predelay": "fx.predelay1",
    "gl.powerX": "gl.supplyX",
    "ma.tanh": "gl.soft1 fx.sat in.sat fx.satb",
  }).flatMap(([as, names]) => names.split(" ").map((n) => [n, as])),
);
