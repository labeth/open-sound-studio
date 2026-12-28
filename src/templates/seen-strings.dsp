import("stdfaust.lib");
declare name "Slow strings";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Two buzzing tones that beat against each other, opened slowly, in a room.";
declare helix_class "synth";
declare tags "pad";
declare nvoices "6";

// The key you press: how high, how hard, and whether it is down. The unit fills them in.
freq = hslider("freq", 220, 20, 8000, 0.01);
gain = hslider("gain", 0.7, 0, 1, 0.01);
gate = button("gate");

// Two buzzing tones, one a little too high. They beat against each other, as two violins do.
two_players = (os.sawtooth(freq) + os.sawtooth(freq * 1.006)) * 0.5;

// Holds back the sharp top, so that it gets soft.
soften_it = fi.lowpass(2, colour);

// Opens slowly when the key goes down, and rings on when you let go.
follow_the_key = *(en.adsr(0.5, 0.5, 0.8, 1.2, gate) * gain * 0.3);

process = two_players : soften_it : follow_the_key;

// A room around all keys together.
room_around = _ <: _, (re.mono_freeverb(0.8, 0.5, 0.5, 0) : *(0.2)) :> _;

effect = room_around;

// A knob on the unit.
colour = hslider("[01]Colour[unit:Hz][scale:log]", 1500, 200, 8000, 1);
