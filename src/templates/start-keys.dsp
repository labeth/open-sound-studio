import("stdfaust.lib");
declare name "My instrument";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "A warm tone for the keys, from three small parts.";
declare helix_class "synth";
declare tags "warm";
declare nvoices "6";

// The key you press: how high, how hard, and whether it is down. The unit fills them in.
freq = hslider("freq", 220, 20, 8000, 0.01);
gain = hslider("gain", 0.7, 0, 1, 0.01);
gate = button("gate");

// A full, buzzing tone, a little like a violin. The key says how high it is.
make_the_tone = os.sawtooth(freq);

// Holds back the sharp top of the tone, so that it gets warm.
warm_it_up = fi.lowpass(2, colour);

// Opens when the key goes down and closes when you let go. A harder hit is louder.
follow_the_key = *(en.adsr(0.01, 0.3, 0.6, 0.3, gate) * gain * 0.3);

process = make_the_tone : warm_it_up : follow_the_key;

// A knob on the unit.
colour = hslider("[01]Colour[unit:Hz][scale:log]", 1200, 100, 10000, 1);
