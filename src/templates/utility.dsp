import("stdfaust.lib");
declare name "New Utility";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Level, balance and phase.";
declare helix_class "utility";
declare tags "gain,stereo";

gain  = hslider("[01]Gain[unit:dB]", 0, -60, 24, 0.1) : ba.db2linear;
pan   = hslider("[02]Balance", 0, -1, 1, 0.01);
flip  = checkbox("[03]Flip Phase");
mono  = checkbox("[04]Mono");

mid(l, r) = select2(mono, l, (l + r) * 0.5), select2(mono, r, (l + r) * 0.5);
sign = 1 - 2 * flip;

process = mid : *(gain * sign * min(1, 1 - pan)), *(gain * sign * min(1, 1 + pan));
