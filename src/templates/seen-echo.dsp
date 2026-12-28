import("stdfaust.lib");
declare name "Fading echoes";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Echoes that get quieter and darker, beside the guitar as it is.";
declare helix_class "delay";
declare tags "echo";

// Waits before it lets the sound out: this is the time between two echoes.
wait = @(int(time * 48));

// Each time round, a little of the top is lost, as in an old tape machine.
lose_some_top = fi.lowpass(1, 2500);

// Each time round it gets quieter. At 100 the echoes would never end.
get_quieter = *(again / 100);

// What comes out goes in again. So one note becomes many echoes.
echoes = wait : (+ ~ (wait : lose_some_top : get_quieter));

// How loud the echoes are beside the guitar.
echoes_in_the_back = *(0.5);

process = _ <: _, (echoes : echoes_in_the_back) :> _;

// Two knobs on the unit.
time = hslider("[01]Time[unit:ms]", 350, 50, 900, 1);
again = hslider("[02]Again[unit:%]", 45, 0, 85, 1);
