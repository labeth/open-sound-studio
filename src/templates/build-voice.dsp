import("stdfaust.lib");
declare name "My voice";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "A tone for the keys that was built step by step.";
declare helix_class "synth";
declare tags "tone";
declare nvoices "6";

// The key you press: how high, how hard, and whether it is down. The unit fills them in.
freq = hslider("freq", 220, 20, 8000, 0.01);
gain = hslider("gain", 0.7, 0, 1, 0.01);
gate = button("gate");

// A full, buzzing tone. The key says how high it is.
make_the_tone = os.sawtooth(freq);

// Opens when the key goes down and closes when you let go. A harder hit is louder.
follow_the_key = *(en.adsr(0.005, 0.2, 0.7, 0.1, gate) * gain * 0.3);

process = make_the_tone : follow_the_key;
