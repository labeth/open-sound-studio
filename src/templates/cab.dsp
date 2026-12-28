import("stdfaust.lib");
declare name "New Cab";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "A speaker cabinet drawn with filters.";
declare helix_class "cab";
declare tags "4x12";

size   = hslider("[01]Size[unit:in][tooltip:Speaker diameter]", 12, 8, 15, 0.5);
air    = hslider("[02]Air[tooltip:Distance of the microphone]", 3, 0, 10, 0.1) * 0.1;
angle  = hslider("[03]Off Axis", 3, 0, 10, 0.1) * 0.1;
low    = hslider("[04]Low Cut[unit:Hz][scale:log]", 80, 20, 400, 1);
high   = hslider("[05]High Cut[unit:Hz][scale:log]", 5200, 2000, 12000, 10);
level  = hslider("[06]Level[unit:dB]", 0, -24, 12, 0.1) : ba.db2linear;

cone   = fi.peak_eq(5, 1150 / size + 10, 40) : fi.peak_eq(-4, 420, 300)
       : fi.peak_eq(6 * (1 - angle), 2700, 1200) : fi.lowpass(4, high * (1 - 0.35 * angle));
room   = _ <: _, (de.delay(512, 41) * 0.35 * air), (de.delay(512, 187) * -0.22 * air) :> _;

process = fi.highpass(2, low) : cone : room : *(level);
