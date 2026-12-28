// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// How a Faust program asks for voices, for the pitch wheel and for an effect behind the voices
// (docs/sound-modules.md §4). The unit's builder follows the same rules (crates/soundc).

const MAX_VOICES = 16;
/** Those an instrument cannot do without: one of each. */
const NEEDED = [["freq", "key"], ["gate"]];

export interface Voices {
  /** 0: it is no instrument. */
  count: number;
  /** What its author should know. */
  problems: string[];
}
/** The entries `[key:value]` of `declare options`. */
// TRLC-LINKS: REQ-SND-098
function entries(options: string): [string, string][] {
  const texts = options.split(/[[\]]/).filter((t) => t.trim());
  return texts.map((t) => {
    const [key, ...value] = t.split(":");
    return [key.trim(), value.join(":").trim()];
  });
}
/** From the program's own line and Faust's options; the line wins. */
// TRLC-LINKS: REQ-SND-098, REQ-SND-099
export function voicesOf(own: string, options: string): Voices {
  const all = entries(options);
  const others = all.filter(([key]) => key !== "midi" && key !== "nvoices");
  const problems = others.map(([key]) => `declare options: ${key} means nothing to the unit and is ignored.`);
  const asked = [own.trim() || undefined, all.find(([key]) => key === "nvoices")?.[1]].filter((n) => n !== undefined);
  const wrong = asked.find((n) => !/^\d+$/.test(n));
  if (wrong !== undefined)
    return { count: 0, problems: [...problems, `nvoices must be a whole number, not "${wrong}".`] };
  const [first = 0, second = first] = asked.map(Number);
  if (first !== second) problems.push(`declare nvoices says ${first} and declare options ${second}: ${first} counts.`);
  if (first > MAX_VOICES)
    problems.push(`nvoices ${first}: an instrument has at most ${MAX_VOICES} voices, and gets those.`);
  return { count: Math.min(first, MAX_VOICES), problems };
}

// TRLC-LINKS: REQ-SND-709
export function isWheel(midi: string): boolean {
  return /^pitch(wheel|bend)/.test(midi);
}
/** Whether a control follows the text of its `[midi:...]` here. */
// TRLC-LINKS: REQ-SND-099
export function isFollowed(midi: string, ofVoices: boolean): boolean {
  return /^(key|ctrl)\s*\d+(\s|$)/.test(midi) || (ofVoices && isWheel(midi));
}
/** What the builder refuses in an instrument; `rests` is where each control of the pitch wheel rests. */
// TRLC-LINKS: REQ-SND-099, REQ-SND-709
export function faultsOf(controls: string[], rests: number[]): string[] {
  const missing = NEEDED.filter((names) => !names.some((n) => controls.includes(n)));
  const faults = missing.map((names) => `An instrument with nvoices needs the control ${names.join(" or ")}.`);
  if (rests.some((r) => r !== rests[0] || (r !== 0 && r !== 1)))
    faults.push("The control of the pitch wheel must rest at 0 (semitones) or at 1 (a factor for the frequency).");
  return faults;
}
const NO_VOICES =
  '"effect" comes after the voices of an instrument, and this sound has none. Put it into process, or add: declare nvoices "8";';
/** An effect that the builder refuses behind these voices. */
// TRLC-LINKS: REQ-SND-099
export function effectFault(voices: number, voice: number, effect: number): string[] {
  if (voices === 0) return [NO_VOICES];
  const sums = voice === 2 && effect === 1;
  return sums || voice === 1 || voice === effect
    ? []
    : [`effect takes ${effect} of the ${voice} channels that a voice gives.`];
}

const NOT_CODE = /\/\/.*|\/\*[\s\S]*?(?:\*\/|$)|"[^"]*"/g;
/** Whether a program defines `effect` itself: not in a comment, a string or the braces of another definition. */
// TRLC-LINKS: REQ-SND-701
export function definesEffect(source: string): boolean {
  let code = source.replace(NOT_CODE, "");
  for (let inner = ""; inner !== code; ) {
    inner = code;
    code = code.replace(/\{[^{}]*\}/g, "");
  }
  return /(?:^|;)\s*effect\s*[=(]/.test(code);
}
