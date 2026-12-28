import("stdfaust.lib");
declare name "My echo";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "An echo that was built step by step.";
declare helix_class "delay";
declare tags "echo";

// Takes the lowest notes down a little, so that they do not drown the others.
less_bass = fi.highpass(1, 150);

process = less_bass;
