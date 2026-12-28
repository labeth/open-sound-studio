import("stdfaust.lib");
declare name "New Drive";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Soft clipping with a tone control.";
declare helix_class "drive";
declare tags "overdrive";

// The first six controls are the six knobs of the unit, in the order of [n].
drive = hslider("[01]Drive[unit:dB][tooltip:Gain into the clipper]", 18, 0, 40, 0.1) : ba.db2linear;
tone  = hslider("[02]Tone[unit:Hz][scale:log]", 3500, 500, 10000, 10);
bite  = hslider("[03]Bite[unit:%][tooltip:Lows removed before the clipper]", 40, 0, 100, 1) * 0.01;
level = hslider("[04]Level[unit:dB]", -9, -30, 6, 0.1) : ba.db2linear;

clip(x) = ma.tanh(x + 0.15) - ma.tanh(0.15);   // a little asymmetry adds even harmonics

process = fi.highpass(1, 60 + 500 * bite) : *(drive) : clip
        : fi.dcblocker : fi.lowpass(1, tone) : *(level);
