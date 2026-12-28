import("stdfaust.lib");
declare name "New Amp";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Two gain stages with a tone stack between them.";
declare helix_class "amp";
declare tags "clean,crunch";

gain   = hslider("[01]Gain", 5, 0, 10, 0.1);
bass   = hslider("[02]Bass", 5, 0, 10, 0.1);
middle = hslider("[03]Middle", 5, 0, 10, 0.1);
treble = hslider("[04]Treble", 5, 0, 10, 0.1);
sag    = hslider("[05]Sag", 3, 0, 10, 0.1) * 0.1;
master = hslider("[06]Master[unit:dB]", -8, -40, 6, 0.1) : ba.db2linear;

stage(g, bias) = *(g) : +(bias) : ma.tanh : fi.dcblocker;
stack = fi.low_shelf((bass - 5) * 3, 130)
      : fi.peak_eq((middle - 5) * 2.4 - 3, 550, 500)
      : fi.high_shelf((treble - 5) * 3, 2800);
// The supply gives way when the input is loud.
supply = _ <: _, (an.amp_follower_ud(0.005, 0.15) : *(sag * 1.5) : +(1)) : /;

process = fi.highpass(1, 90) : supply : stage(1 + gain * gain * 0.6, 0.2) : stack
        : stage(2 + gain * 0.3, -0.1) : fi.lowpass(2, 6800) : *(master);
