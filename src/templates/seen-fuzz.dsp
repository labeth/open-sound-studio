import("stdfaust.lib");
declare name "Buzzing fuzz";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "The guitar made far too strong and cut off flat.";
declare helix_class "drive";
declare tags "fuzz";

// Takes the lowest notes down a little, so that they do not drown the others.
less_bass = fi.highpass(1, 150);

// Makes the guitar a hundred times as strong, or more. Alone this is only loud.
far_too_strong = *(strength);

// Cuts the wave off flat, above and below. This is where the buzzing comes from.
cut_off_flat = max(-0.6) : min(0.6);

// Holds back the sharpest buzz.
round_it_off = fi.lowpass(2, tone);

// How loud it comes out.
loudness = *(0.3);

process = less_bass : far_too_strong : cut_off_flat : round_it_off : loudness;

// Two knobs on the unit.
strength = hslider("[01]Fuzz[unit:dB]", 40, 10, 60, 0.1) : ba.db2linear;
tone = hslider("[02]Tone[unit:Hz][scale:log]", 3500, 500, 10000, 10);
