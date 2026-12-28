import("stdfaust.lib");
declare name "Trembling amplifier";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Gets louder and quieter by itself, many times a second.";
declare helix_class "modulation";
declare tags "tremolo";

// Goes slowly down and up again. It is a number that moves, and too slow to be a tone.
slow_wave = 1 - depth / 100 * (0.5 + 0.5 * os.osc(speed));

// A little warmth, as from an old amplifier.
warm_it_up = *(2) : ma.tanh : *(0.6);

// Makes the sound as loud as the slow wave says: down and up, again and again.
turn_the_volume = *;

process = warm_it_up, slow_wave : turn_the_volume;

// Two knobs on the unit.
speed = hslider("[01]Speed[unit:Hz]", 5, 0.5, 12, 0.1);
depth = hslider("[02]Depth[unit:%]", 70, 0, 100, 1);
