import("stdfaust.lib");
declare name "My guitar sound";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Rough and warm, to begin with.";
declare helix_class "drive";
declare tags "overdrive";

// Takes away the rumble under the lowest string. What comes next then stays clear.
cut_the_rumble = fi.highpass(1, 90);

// Pushes the guitar against a soft ceiling. Quiet notes stay clean, loud ones get rough.
make_it_rough = *(push) : ma.tanh;

// Holds back the sharp top, as the loudspeaker of an amplifier does.
soften_the_edge = fi.lowpass(2, edge);

// How loud it comes out.
loudness = *(0.3);

process = cut_the_rumble : make_it_rough : soften_the_edge : loudness;

// Two knobs on the unit.
push = hslider("[01]Rough[unit:dB]", 20, 0, 40, 0.1) : ba.db2linear;
edge = hslider("[02]Edge[unit:Hz][scale:log]", 3000, 500, 10000, 10);
