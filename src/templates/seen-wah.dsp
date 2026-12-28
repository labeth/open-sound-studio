import("stdfaust.lib");
declare name "Wah that follows your hand";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "A filter that opens the more, the harder a string is hit.";
declare helix_class "eq";
declare tags "wah";

// Measures how hard the string is hit. The result is a number, not a sound.
how_hard = an.amp_follower_ar(0.005, 0.25) : *(sense) : min(1);

// Holds back the top. The harder the string is hit, the more it lets through, and it whistles at the limit.
open_and_close(sound, hard) = sound : fi.resonlp(250 + 2200 * hard, 4, 0.8);

// How loud it comes out.
loudness = *(0.8);

process = _ <: _, how_hard : open_and_close : loudness;

// A knob on the unit.
sense = hslider("[01]Sense", 6, 1, 20, 0.1);
