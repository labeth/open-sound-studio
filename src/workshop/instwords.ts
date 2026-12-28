// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The parts of the library for instruments (library/lib/inst.lib) in plain words. A program calls that file in.
import { word } from "./libwords.ts";
import type { Word } from "./words.ts";

const RINGS = "A stroke makes it ring like a bar or a bell. A steady sound keeps it ringing.";
const STRUCK = "It rings by itself and dies away, like something that was struck.";
export const INSTRUMENT: Record<string, Word> = {
  "in.vco": word(
    "Bright or hollow tone",
    "Makes a tone by itself. A switch chooses its wave: like the teeth of a saw, or jumping between up and down.",
    "Buzzing and full, or hollow like a clarinet, and thin and nasal when the jumps are narrow.",
  ),
  "in.syncp": word(
    "Tone that starts again",
    "Makes a bright tone that begins anew with every swing of a second, lower one.",
    "Sharp and tearing, and it changes as it is swept.",
  ),
  "in.op": word(
    "Bent round tone",
    "Makes a round tone by itself. Another tone can push it back and forth, and that gives it overtones.",
    "Soft when it is not pushed, like a bell or metal when it is.",
  ),
  "in.opfb": word(
    "Round tone that bends itself",
    "Makes a round tone, and what comes out pushes it back and forth.",
    "From soft to buzzing, the more it is pushed.",
  ),
  "in.formant": word(
    "Part of a vowel",
    "Makes the overtones around one place loud, as the mouth does when it speaks a vowel.",
    "One alone hums. A few together say ah or oh.",
  ),
  "in.string": word(
    "String",
    "A short wave runs round and round, as on a string, and gets a little weaker each time.",
    `Like a string that was plucked. ${STRUCK}`,
  ),
  "in.comb": word(
    "Where it is plucked",
    "Takes away the overtones that a string does not have when it is plucked at this place.",
    "Thin and sharp near the end of the string, round in the middle.",
  ),
  "in.ring": word("Something that rings", "Swings at one pitch when something comes in, and fades.", RINGS),
  "in.ringc": word("Something that rings", "Swings at one pitch when something comes in, and fades.", RINGS),
  "in.mallet": word(
    "Stroke of a mallet",
    "Gives one short push when the key goes down.",
    "A dull knock. What rings behind it makes the tone.",
  ),
  "in.struck": word("Stroke on a string", "Gives one short push when the key goes down.", "A short knock."),
  "in.adsr": word(
    "Rise and fall",
    "Follows the key: up when it goes down, on while it is held, and back to nothing when it is released.",
    "Nothing by itself. It gives a tone its beginning and its end.",
  ),
  "in.envelope": word(
    "Knobs for rise and fall",
    "Four knobs: how fast a note gets loud, how fast it falls back, how loud it stays, and how long it fades.",
    "What they change is what they are joined to.",
  ),
  "in.fall": word(
    "Fade after the stroke",
    "Jumps up when the key goes down and falls from there, faster once the key is released.",
    "Nothing by itself. It makes a tone fade like a struck one.",
  ),
  "in.decay": word("Short fade", "Jumps up at a stroke and fades in a set time.", "Nothing by itself."),
  "in.ladder": word(
    "Filter that can sing",
    "Holds the top back very firmly, and can make the place where it begins louder.",
    "Dark and thick. With much of the second it whistles as it moves.",
  ),
  "in.bp2": word(
    "Only one range",
    "Lets one range of the sound through and holds back what is below and above.",
    "Thin and hollow, as if through a pipe.",
  ),
  "in.joined": word(
    "No click at a new key",
    "Bends the wave softly into the new note when a key is pressed while the last one still sounds.",
    "No change. Without it there would be a small click.",
  ),
  "in.place": word(
    "Left or right by the key",
    "Puts low keys more to the left and high keys more to the right, as they are for the player.",
    "With headphones the keys stand beside each other.",
  ),
  "in.pan": word("Left or right", "Puts the sound in one place between left and right.", "It moves to one side."),
  "in.board": word(
    "Wood of the body",
    "Spreads each stroke over a moment, as the wood of an instrument does.",
    "Softer and wider.",
  ),
  "in.tremolo": word(
    "Tremolo",
    "Makes the sound louder and quieter in turn, once on the left and once on the right.",
    "It trembles, and wanders from side to side.",
  ),
  "in.tremolo1": word("Tremolo", "Makes the sound louder and quieter, again and again.", "It trembles."),
  "in.ensemble": word(
    "Several at once",
    "Adds copies of the sound that come a little late, and drift.",
    "Wide and soft, as if a few played the same.",
  ),
  "in.strings3": word(
    "String machine",
    "Adds three copies that come a little late, and drift against each other.",
    "The wide, shimmering sound of an old string machine.",
  ),
  "in.rotary": word(
    "Turning speaker",
    "Turns a horn and a drum in front of the sound, slowly or fast.",
    "It swirls, as an old organ does.",
  ),
  "in.lfo": word("Slow wave", "Goes up and down a few times a second.", "Nothing by itself. It moves something else."),
  "in.slew": word("Take your time", "Lets a value move to its new place slowly.", "No jumps."),
  "in.pitchg": word("Pitch that slides", "How high the key is. It slides there from the last key.", "It is a number."),
  "in.pitchtied": word(
    "Pitch that slides",
    "How high the key is. It slides there when the last key is still down.",
    "It is a number.",
  ),
  "in.strike": word("The moment of a key", "1 for an instant when a key goes down, else 0.", "It is a number."),
  "in.level": word(
    "Level and pedal",
    "What the knob Level and the volume pedal say together.",
    "Only the loudness changes.",
  ),
  "in.mod": word(
    "Wheel or pressure",
    "How far the wheel is turned or how hard the keys are pressed.",
    "It is a number.",
  ),
};
