import("stdfaust.lib");
declare name "Small organ";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Three plain tones for every key, as from three pipes.";
declare helix_class "keys";
declare tags "organ";
declare nvoices "8";

// The key you press: how high, how hard, and whether it is down. The unit fills them in.
freq = hslider("freq", 220, 20, 8000, 0.01);
gain = hslider("gain", 0.7, 0, 1, 0.01);
gate = button("gate");

// The deepest pipe: a plain tone at the pitch of the key.
low_pipe = os.osc(freq);

// A pipe an octave higher.
middle_pipe = os.osc(freq * 2) * 0.6;

// A small pipe above that. It makes the organ sound clear.
high_pipe = os.osc(freq * 3) * bright / 10;

// Sounds while the key is down. An organ does not fade, and it does not hear how hard you play.
follow_the_key = *(en.asr(0.01, 1, 0.08, gate) * 0.08);

process = low_pipe + middle_pipe + high_pipe : follow_the_key;

// A knob on the unit.
bright = hslider("[01]Bright", 4, 0, 10, 0.1);
