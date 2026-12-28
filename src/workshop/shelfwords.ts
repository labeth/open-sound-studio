// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Where the parts of the library's sounds stand on the shelf: by what is heard, and not by what they are called in
// their own sound.

/** The few groups at the top, in their order. */
export const GROUPS = ["Rough", "Tone", "Echo", "Movement", "Other notes", "Room", "Speaker", "Whole effects"] as const;
export type Group = (typeof GROUPS)[number];
export interface Thing {
  group: Group;
  /** What the box on the shelf is called. */
  name: string;
  /** One sentence for all of its kinds; without it the part speaks for itself. */
  says?: string;
  /** What bends the wave does more of it when it is pushed harder: so many times as strong as the sound that comes in,
   * as in the amplifier that it is from. */
  push?: number;
}
const VALVE = "Bends the wave as a valve does: softly, and more so when it is pushed harder.";
const CLIP = "Cuts the wave off at its tops, which makes it buzz.";
/** Parts of one kind that come from many sounds. */
const SAME: [RegExp, Thing][] = [
  [/^(First|Second|Third|Fourth) valve$/, { group: "Rough", name: "A valve", says: VALVE, push: 12 }],
  [/^((First|Second) distortion|Distortion|One stage)$/, { group: "Rough", name: "A distortion", says: CLIP, push: 1 }],
  [
    /^Power amp$/,
    {
      group: "Rough",
      name: "Power amp",
      says: "The part that drives the speaker. It bends strong notes, and gives way a little when they last.",
      push: 8,
    },
  ],
  [
    /^(Tone controls|Tone|Middle|Bottom|Top|Tilt)$/,
    { group: "Tone", name: "Tone controls", says: "Make the bottom, the middle and the top louder or quieter." },
  ],
  [
    /^Speaker$/,
    {
      group: "Speaker",
      name: "Speaker",
      says: "A loudspeaker in its box, as a microphone hears it. It takes the harsh top away.",
    },
  ],
  [
    /^(Tail of the room|Ring of the (room|plate)|Echoes and a room)$/,
    { group: "Room", name: "The sound of a room", says: "So many echoes that they melt together, and fade." },
  ],
  [
    /^Moving notches$/,
    {
      group: "Movement",
      name: "Moving notches",
      says: "Takes narrow bands out of the sound and moves them up and down: it swirls.",
    },
  ],
  [
    /^((Two |Three |Eight )?[Ss]waying cop(y|ies)|Drifting copy)$/,
    {
      group: "Movement",
      name: "Swaying copies",
      says: "Adds the sound again, a little later and with a pitch that sways: it gets wide.",
    },
  ],
  [
    /^(Octaves|One and two octaves below)$/,
    { group: "Other notes", name: "Octaves", says: "Adds the same notes one or two octaves away." },
  ],
];
/** Parts that need another push than their kind, by their sound and their name there. This one swallows what is quiet: at
 * 1 hardly anything gets through, and what makes up for that would blow the sound up when it is pushed a little more. */
const PUSHED: Record<string, number> = { "Gated Fuzz: Second distortion": 8 };
/** One half of something, or what only prepares another part: alone it says nothing to the ear. */
const NOT_ALONE =
  /^(Walls on the|Room on the|Left |Right |Two ears|One ear|Put together|Way (in|out)|Before the chip|Into the phaser|Guitar volume|Gain|Volume|Level|Low and high apart|One stage with|(Low|High) part|For the tremolo|Hammer|Difference of|Breathing supply|(Bright|Dark) channel|Two waves|Width|Wait on)/;
const BY_CLASS: Record<string, Group> = {
  ...{ amp: "Rough", drive: "Rough", eq: "Tone", filter: "Tone", dynamics: "Tone" },
  ...{ utility: "Tone", delay: "Echo", modulation: "Movement", pitch: "Other notes", reverb: "Room" },
};
/** What comes from a sound of one kind and is heard as another. */
const HEARD: [RegExp, Group][] = [
  [/^(Wooden body|Softer attack|Even out|Lift the top|More body|Bring out the middle)/, "Tone"],
  [/^(Turning|Trembl)/, "Movement"],
  [/^(Amplifier|Coarse steps|Fold it up)/, "Rough"],
  [/^Fade in/, "Tone"],
];
/** The box for a part that has a name in its sound; null for one that cannot stand alone. */
// TRLC-LINKS: REQ-SND-980, REQ-SND-981
export function thingOf(title: string, { cls, title: from }: { cls: string; title: string }): Thing | null {
  if (NOT_ALONE.test(title)) return null;
  const same = SAME.find(([r]) => r.test(title))?.[1];
  if (same) return { ...same, push: PUSHED[`${from}: ${title}`] ?? same.push };
  const group = HEARD.find(([r]) => r.test(title))?.[1] ?? BY_CLASS[cls];
  return group ? { group, name: title } : null;
}
const whole = (name: string, says: string): Thing => ({ group: "Whole effects", name, says });
/** Whole effects by the first of these words among their tags, or else by their class. */
const WHOLE: [RegExp, Thing][] = [
  [/^amp$/, whole("Amplifier", "All of an amplifier but its speaker.")],
  [/^drive$/, whole("Distortion pedal", "Makes the sound stronger and bends it, with its own tone behind it.")],
  [/^(chorus|doubler)$/, whole("Chorus", "Adds copies whose pitch sways: as if several played at once.")],
  [/^phaser$/, whole("Phaser", "Moves notches through the sound: it swirls.")],
  [/^flanger$/, whole("Flanger", "Adds a copy that sweeps close to the sound: like a jet that flies over.")],
  [/^(tremolo|pan)$/, whole("Tremolo", "Makes the sound louder and quieter, again and again, or lets it wander.")],
  [/^(vibrato|rotary)$/, whole("Swaying pitch", "Lets the pitch go up and down, as a turning speaker does.")],
  [/^(ring|shift|lofi)$/, whole("Strange tones", "Moves or breaks the tones, so that they fit no scale any more.")],
  [/^(wah|vowel)$/, whole("Wah", "Moves a narrow filter up and down: it speaks.")],
  [/^(filter|eq)$/, whole("Filter and tone", "Lets some of the sound through and holds back the rest.")],
  [/^delay$/, whole("Echo", "The sound again, a little later.")],
  [/^reverb$/, whole("Room", "Puts the sound into a room.")],
  [/^pitch$/, whole("Other notes", "Adds or plays notes that you did not play.")],
  [/^dynamics$/, whole("Even out", "Turns loud and quiet moments up or down by itself.")],
];
// TRLC-LINKS: REQ-SND-981
export function wholeOf(cls: string, { tags, title }: { tags: string[]; title: string }): Thing | null {
  if (cls === "utility" || cls === "cab") return null;
  const words = [...tags, ...title.toLowerCase().split(" "), cls];
  return (
    WHOLE.filter(([r]) => r.test(cls) || ["modulation", "filter", "eq"].includes(cls)).find(([r]) =>
      words.some((t) => r.test(t)),
    )?.[1] ?? null
  );
}
/** What somebody may type who looks for a group, beside the names on the shelf. */
export const ALSO: Record<Group, string> = {
  Rough: "distortion overdrive fuzz rough dirty crunch valve tube buzz drive",
  Tone: "tone filter eq bass treble body thin",
  Echo: "echo delay again tape loop",
  Movement: "chorus phaser flanger tremolo vibrato wobble tremble swirl sway wide leslie",
  "Other notes": "pitch octave harmony detune transpose",
  Room: "reverb hall church plate space ambience",
  Speaker: "cabinet cab box microphone",
  "Whole effects": "pedal effect amplifier",
};
