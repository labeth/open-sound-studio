// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The files that Faust itself brings: none of the player's own can have the name of one of them.
const NAMES = `aanl all analyzers basics compressors delays demos dx7 effect envelopes fds filter filters hoa instruments
interpolators linearalgebra math maths maxmsp mi misceffects music noises oscillator oscillators phaflangers physmodels
platform quantizers reducemaps reverbs routes sf signals soundfiles spats stdfaust synths tonestacks tubes vaeffects
version wdmodels webaudio`;
export const FAUST_FILES: ReadonlySet<string> = new Set(NAMES.split(/\s+/).map((n) => `${n}.lib`));
